import { initViewer, loadJerseyModel, getActiveModel, setPartColor, setTrimColor, applyTextureToPanel, applyTextureToBack, applyTextureToShortsFront, applyTextureToShortsBack, applyMaterialFinish, changeEnvironment, fitCameraToObject, setCameraAngle, setCameraFocus, triggerShowcaseSpin, setMannequinSkin, PRESET_SKINS } from './threeViewer.js?v=20261128_race_fix';
import { DesignStore, DEFAULT_COORDS, VIEW_PIECES, createDefaultDesign } from './designStore.js';
import { KitRenderer, Preview2D, Viewer3D } from './kitRenderer.js';
import { getDragTargets, findDragTarget, dragPatch } from './kitLayout.js';
import { generateRandomDesign } from './randomDesign.js';
import { GOOGLE_FONTS } from './googleFontsList.js';
import { generateParameterizedPatterns } from './patternsGenerator.js';

/*
 * Editor architecture
 *
 *   UI handlers ──store.update(patch)──▶ DesignStore ──notify──▶ KitRenderer ─▶ 2D preview + 3D viewer
 *                                                    └────────▶ autosave (debounced)
 *
 * Handlers only say WHAT changed. Rendering, 2D/3D sync and saving happen in one place,
 * so a new control is one `store.update({...})` call and can't forget to sync a view.
 *   designStore.js  – state + defaults (Observer subject)
 *   kitRenderer.js  – 2D preview / 3D viewer rendering (Observer, Strategy, Facade)
 *   kitLayout.js    – shared 2D geometry + draggable elements
 */

const SESSION_DRAFT_KEY = 'modelyx_editor_draft';
const LOCAL_AUTOSAVE_KEY = 'modelyx_autosave_draft';
const AUTOSAVE_DELAY_MS = 400;

const store = new DesignStore(createDefaultDesign());
// Live alias of the store's state. Its identity never changes, so it never goes stale.
const currentDesign = store.state;
let kitRenderer = null;

function persistWorkingDraft(designObj = currentDesign) {
    try {
        const cleanCopy = { ...(designObj || currentDesign) };
        delete cleanCopy.customLogoImage;
        const json = JSON.stringify(cleanCopy);
        sessionStorage.setItem(SESSION_DRAFT_KEY, json);
        localStorage.setItem(LOCAL_AUTOSAVE_KEY, json);
    } catch (e) {}
}

let autosaveTimer = 0;

/** Store observer: saves the working draft shortly after the last change, not on every drag frame. */
function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(flushAutosave, AUTOSAVE_DELAY_MS);
}

/** Writes a pending autosave now (also runs when the tab is hidden or the page unloads). */
function flushAutosave() {
    if (!autosaveTimer) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
    if (!window._suppressAutosavePersist) {
        persistWorkingDraft(currentDesign);
    }
}

function cancelAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
}

/** Wires the 2D canvases and the Three.js viewer behind one renderer. */
function createKitRenderer() {
    const viewer = new Viewer3D({
        loadJerseyModel, getActiveModel, setPartColor, setTrimColor,
        applyTextureToPanel, applyTextureToBack, applyTextureToShortsFront, applyTextureToShortsBack,
        applyMaterialFinish, changeEnvironment, setMannequinSkin
    });
    const preview = new Preview2D({ front: 'canvasFront2D', back: 'canvasBack2D', side: 'canvasSide2D' });
    return new KitRenderer({ preview, viewer, getDesign: () => currentDesign });
}

export function initEditor() {
    const urlParams = new URLSearchParams(window.location.search);
    const isRemixMode = urlParams.get('remix') === '1';

    // Restore saved design draft from active session or cross-tab autosave backup
    const sessionDraft = isRemixMode ? null : sessionStorage.getItem(SESSION_DRAFT_KEY);
    const autoDraft = (!isRemixMode && !sessionDraft) ? localStorage.getItem(LOCAL_AUTOSAVE_KEY) : null;
    const savedDraft = sessionDraft || autoDraft;
    if (savedDraft) {
        try {
            const parsed = JSON.parse(savedDraft);
            store.replace(createDefaultDesign(parsed));
            if (currentDesign.customFont) {
                loadGoogleFont(currentDesign.customFont);
            }
            if (autoDraft && parsed && ['full', 'jersey', 'shorts'].includes(parsed.viewPiece) && !sessionStorage.getItem('modelyx_product_chosen')) {
                sessionStorage.setItem('modelyx_product_chosen', parsed.viewPiece);
            }
            if (autoDraft) {
                window._restoredFromAutosave = true;
            }
        } catch (e) {
            console.error('Failed to parse draft', e);
        }
    }
    const savedChosenPiece = sessionStorage.getItem('modelyx_product_chosen');
    if (!currentDesign.viewPiece && VIEW_PIECES.includes(savedChosenPiece)) {
        store.update({ viewPiece: savedChosenPiece });
    } else if (VIEW_PIECES.includes(savedChosenPiece) && (!savedDraft || currentDesign.viewPiece === 'full')) {
        store.update({ viewPiece: savedChosenPiece });
    }

    if (urlParams.get('scanned') === '1') {
        const scannedColor = localStorage.getItem('modelyx_color');
        if (scannedColor) {
            store.update({ baseColor: scannedColor });
        }
        const scannedAccent = localStorage.getItem('modelyx_accent_color');
        if (scannedAccent) {
            store.update({ accentColor: scannedAccent });
        }
        const cleanUrl = window.location.pathname + (urlParams.get('exit') ? `?exit=${urlParams.get('exit')}` : '');
        window.history.replaceState({}, document.title, cleanUrl);
    }

    // Always the live design object (it is never reassigned, only updated in place).
    window.currentDesign = currentDesign;
    window.applyDesign = applyDesign;
    window.syncUI = syncUI;
    window.persistWorkingDraft = () => persistWorkingDraft(currentDesign);
    window.setDesignFabric = (fabricName) => {
        store.update({ fabricType: fabricName || 'Dri-FIT' });
        persistWorkingDraft(currentDesign);
        if (typeof window._syncFabricUI === 'function') {
            window._syncFabricUI(currentDesign.fabricType);
        }
    };
    window.loadDesignDraft = (savedDesign) => {
        if (!savedDesign || typeof savedDesign !== 'object') return;
        window._suppressAutosavePersist = false;
        const cleanCopy = { ...savedDesign };
        delete cleanCopy.customLogoImage;

        // One replace() redraws 2D + 3D and swaps model / showroom / skin when they differ.
        store.replace(createDefaultDesign(cleanCopy));
        if (currentDesign.customFont) {
            loadGoogleFont(currentDesign.customFont);
        }
        syncUI(currentDesign);

        const nextPiece = VIEW_PIECES.includes(currentDesign.viewPiece) ? currentDesign.viewPiece : 'full';
        if (typeof window._updatePieceUI === 'function') {
            window._updatePieceUI(nextPiece);
        }
        persistWorkingDraft(currentDesign);
        if (typeof window.loadFabricStocks === 'function') {
            window.loadFabricStocks({
                notifyAutoSwitch: true,
                previousFabric: currentDesign.fabricType
            });
        }
    };
    window.resetToNewDesign = () => {
        window._suppressAutosavePersist = false;
        store.replace(createDefaultDesign());
        const fontSearchInput = document.getElementById('customFontSearch');
        if (fontSearchInput) fontSearchInput.value = '';
        syncUI(currentDesign);
        if (typeof window._updatePieceUI === 'function') {
            window._updatePieceUI('full');
        }
        // A brand-new design has no saved draft: drop the stored copies AND the pending autosave,
        // otherwise the debounced save would write the blank design back a moment later.
        cancelAutosave();
        try {
            sessionStorage.removeItem(SESSION_DRAFT_KEY);
            sessionStorage.removeItem('modelyx_product_chosen');
            localStorage.removeItem(LOCAL_AUTOSAVE_KEY);
        } catch (e) {}
        if (typeof window.loadFabricStocks === 'function') {
            window.loadFabricStocks();
        }
    };
    window.captureDesignThumbnail = () => {
        try {
            if (kitRenderer) kitRenderer.flush(); // make sure the 2D canvas shows the live design
            const srcCanvas = document.getElementById('canvasFront2D');
            if (!srcCanvas) return null;
            const thumb = document.createElement('canvas');
            thumb.width = 240;
            thumb.height = 240;
            const tCtx = thumb.getContext('2d');
            tCtx.fillStyle = '#030712';
            tCtx.fillRect(0, 0, 240, 240);
            tCtx.drawImage(srcCanvas, 0, 0, 240, 240);
            const webp = thumb.toDataURL('image/webp', 0.82);
            if (webp && webp.startsWith('data:image/webp;base64,')) return webp;
            return thumb.toDataURL('image/png');
        } catch (e) {
            return null;
        }
    };
    // Goes through the store so the saved design, the swatches and the 3D mannequin agree.
    window.setMannequinSkin = (skinKey) => {
        store.update({ skinTone: skinKey || 'black' });
        if (typeof window._updateActiveSkinSwatches === 'function') {
            window._updateActiveSkinSwatches(currentDesign.skinTone);
        }
    };
    window.PRESET_SKINS = PRESET_SKINS;
    window.switchModel = (gender, type) => {
        const patch = {};
        if (gender) patch.gender = gender;
        if (type) patch.jerseyType = type;
        store.update(patch); // the 3D viewer reloads the GLB only if fit/silhouette actually changed
        syncUI(currentDesign);
    };

    window._suppressAutosavePersist = isRemixMode;

    generateParameterizedPatterns();
    initViewer('jerseyCanvas', currentDesign.jerseyType || 'sleeveless', currentDesign.gender || 'male');

    kitRenderer = createKitRenderer();
    store.subscribe(kitRenderer.onDesignChange);
    store.subscribe(scheduleAutosave);
    window.addEventListener('pagehide', flushAutosave);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushAutosave();
    });

    kitRenderer.renderNow(); // first paint: 2D canvases + 3D showroom, skin and artwork
    if (!window._suppressAutosavePersist) {
        persistWorkingDraft(currentDesign); // keep restored/scanned values even if nothing else changes
    }
    syncUI(currentDesign);
    bindControls();

    window.addEventListener('viewer:ready', () => {
        kitRenderer.onModelReady(); // a new GLB has default materials: dress it with the current kit
        const activePiece = currentDesign.viewPiece || 'full';
        if (activePiece !== 'full') {
            setCameraFocus(activePiece);
            if (typeof window._setActiveFocusBtn === 'function') {
                window._setActiveFocusBtn(activePiece);
            }
        }
    });
}

function bindControls() {
    // Model Fit & Gender selector
    const genderMale = document.getElementById('genderMale');
    const genderFemale = document.getElementById('genderFemale');
    const lblGender = document.getElementById('lblGender');

    function updateGenderUI(gender) {
        const badge2D = document.getElementById('badge2DGender');
        if (gender === 'female') {
            if (genderFemale) genderFemale.className = 'flex items-center justify-center gap-1.5 p-2.5 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
            if (genderMale) genderMale.className = 'flex items-center justify-center gap-1.5 p-2.5 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
            if (lblGender) lblGender.textContent = "Women's";
            if (badge2D) {
                badge2D.className = 'px-2.5 py-1 text-xs font-bold rounded-lg bg-pink-500/20 text-pink-300 border border-pink-500/40 flex items-center gap-1 shadow-sm shadow-pink-500/20';
                badge2D.innerHTML = '👩 Women\'s Fit';
            }
        } else {
            if (genderMale) genderMale.className = 'flex items-center justify-center gap-1.5 p-2.5 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
            if (genderFemale) genderFemale.className = 'flex items-center justify-center gap-1.5 p-2.5 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
            if (lblGender) lblGender.textContent = "Men's";
            if (badge2D) {
                badge2D.className = 'px-2.5 py-1 text-xs font-bold rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 flex items-center gap-1 shadow-sm shadow-indigo-500/20';
                badge2D.innerHTML = '👨 Men\'s Fit';
            }
        }
    }

    // The store change redraws the 2D cut and makes the 3D viewer swap the model (only if it differs).
    if (genderMale) {
        genderMale.addEventListener('click', () => {
            updateGenderUI('male');
            store.update({ gender: 'male' });
        });
    }
    if (genderFemale) {
        genderFemale.addEventListener('click', () => {
            updateGenderUI('female');
            store.update({ gender: 'female' });
        });
    }

    // Jersey Silhouette Style selector
    const typeSleeveless = document.getElementById('typeSleeveless');
    const typeTshirt = document.getElementById('typeTshirt');
    const lblJerseyType = document.getElementById('lblJerseyType');

    function updateJerseyTypeUI(type) {
        if (type === 'tshirt') {
            if (typeTshirt) {
                typeTshirt.className = 'flex flex-col items-center justify-center p-2.5 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
            }
            if (typeSleeveless) {
                typeSleeveless.className = 'flex flex-col items-center justify-center p-2.5 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
            }
            if (lblJerseyType) lblJerseyType.textContent = 'T-Shirt (Sleeved)';
        } else {
            if (typeSleeveless) {
                typeSleeveless.className = 'flex flex-col items-center justify-center p-2.5 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
            }
            if (typeTshirt) {
                typeTshirt.className = 'flex flex-col items-center justify-center p-2.5 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
            }
            if (lblJerseyType) lblJerseyType.textContent = 'Sleeveless';
        }
    }

    if (typeSleeveless) {
        typeSleeveless.addEventListener('click', () => {
            updateJerseyTypeUI('sleeveless');
            store.update({ jerseyType: 'sleeveless' });
        });
    }
    if (typeTshirt) {
        typeTshirt.addEventListener('click', () => {
            updateJerseyTypeUI('tshirt');
            store.update({ jerseyType: 'tshirt' });
        });
    }

    // Basic color inputs
    document.getElementById('baseColor').addEventListener('input', e => {
        store.update({ baseColor: e.target.value });
    });

    document.getElementById('accentColor').addEventListener('input', e => {
        store.update({ accentColor: e.target.value });
    });

    document.getElementById('tertiaryColor').addEventListener('input', e => {
        store.update({ tertiaryColor: e.target.value });
    });

    // Color DNA Scanner launch & quick-apply controls
    const btnLaunchScanner = document.getElementById('btnLaunchScanner');
    if (btnLaunchScanner) {
        btnLaunchScanner.addEventListener('click', () => {
            persistWorkingDraft();
            window.location.href = 'scanner.html?from=editor';
        });
    }

    const btnApplyScannedBase = document.getElementById('btnApplyScannedBase');
    if (btnApplyScannedBase) {
        btnApplyScannedBase.addEventListener('click', () => {
            const scannedColor = localStorage.getItem('modelyx_color');
            if (scannedColor) {
                const baseInput = document.getElementById('baseColor');
                if (baseInput) baseInput.value = scannedColor;
                store.update({ baseColor: scannedColor });
            }
        });
    }

    const btnApplyScannedAccent = document.getElementById('btnApplyScannedAccent');
    if (btnApplyScannedAccent) {
        btnApplyScannedAccent.addEventListener('click', () => {
            const scannedColor = localStorage.getItem('modelyx_accent_color') || localStorage.getItem('modelyx_color');
            if (scannedColor) {
                const accentInput = document.getElementById('accentColor');
                if (accentInput) accentInput.value = scannedColor;
                store.update({ accentColor: scannedColor });
            }
        });
    }

    // Preset Styles Definition for Visual 1-Tap Apply
    const PRESET_STYLES = {
        cyber_volt: {
            baseColor: '#0284C7',
            accentColor: '#FACC15',
            tertiaryColor: '#FFFFFF',
            pattern: 'stripes',
            logo: 'star',
            finish: 'satin'
        },
        miami_heat: {
            baseColor: '#18181B',
            accentColor: '#DC2626',
            tertiaryColor: '#EA580C',
            pattern: 'gradient',
            logo: 'flame',
            finish: 'matte'
        },
        lakers_gold: {
            baseColor: '#4C1D95',
            accentColor: '#FACC15',
            tertiaryColor: '#FFFFFF',
            pattern: 'panel',
            logo: 'shield',
            finish: 'metallic'
        },
        stealth_black: {
            baseColor: '#18181B',
            accentColor: '#27272A',
            tertiaryColor: '#71717A',
            pattern: 'carbon_scratch',
            logo: 'shield',
            finish: 'carbon'
        },
        ocean_wave: {
            baseColor: '#082F49',
            accentColor: '#0284C7',
            tertiaryColor: '#38BDF8',
            pattern: 'tidal_wave',
            logo: 'vortex',
            finish: 'satin'
        },
        apex_predator: {
            baseColor: '#020617',
            accentColor: '#4F46E5',
            tertiaryColor: '#EC4899',
            pattern: 'apex_gamer',
            logo: 'eagle',
            finish: 'metallic'
        }
    };

    // Helper to update pattern visual cards state
    function updatePatternCardsUI(activePattern) {
        const lblActive = document.getElementById('lblActivePattern');
        if (lblActive) {
            lblActive.textContent = `(${activePattern || 'Solid'})`;
        }
        const cards = document.querySelectorAll('.pattern-card');
        cards.forEach(card => {
            const pat = card.getAttribute('data-pattern');
            if (pat === activePattern) {
                card.className = 'pattern-card group flex flex-col items-center p-2 rounded-xl border border-indigo-500 bg-indigo-600/25 ring-2 ring-indigo-500 shadow-md shadow-indigo-950/40 text-white font-bold transition cursor-pointer';
            } else {
                card.className = 'pattern-card group flex flex-col items-center p-2 rounded-xl border border-slate-700/80 bg-slate-900/80 hover:border-indigo-500/70 hover:bg-slate-800 text-slate-300 font-medium transition cursor-pointer';
            }
        });
    }

    // Helper to update logo visual cards state
    function updateLogoCardsUI(activeLogo) {
        const lblActive = document.getElementById('lblActiveLogo');
        if (lblActive) {
            lblActive.textContent = `(${activeLogo === 'none' ? 'No Badge' : (activeLogo || 'None')})`;
        }
        const cards = document.querySelectorAll('.logo-card');
        cards.forEach(card => {
            const logo = card.getAttribute('data-logo');
            if (logo === activeLogo) {
                card.className = 'logo-card group flex flex-col items-center justify-center p-2 rounded-xl border border-indigo-500 bg-indigo-600/25 ring-2 ring-indigo-500 shadow-md shadow-indigo-950/40 text-white font-bold transition cursor-pointer';
            } else {
                card.className = 'logo-card group flex flex-col items-center justify-center p-2 rounded-xl border border-slate-700/80 bg-slate-900/80 hover:border-indigo-500/70 hover:bg-slate-800 text-slate-300 font-medium transition cursor-pointer';
            }
        });
    }

    // Expose helpers globally for syncUI
    window._updatePatternCardsUI = updatePatternCardsUI;
    window._updateLogoCardsUI = updateLogoCardsUI;

    // Wire up Visual Selectable Pattern Cards
    document.querySelectorAll('.pattern-card').forEach(card => {
        card.addEventListener('click', () => {
            const pat = card.getAttribute('data-pattern');
            if (!pat) return;
            const patSelect = document.getElementById('pattern');
            if (patSelect) patSelect.value = pat;
            updatePatternCardsUI(pat);
            store.update({ pattern: pat });
        });
    });

    // Wire up Visual Selectable Logo Cards
    document.querySelectorAll('.logo-card').forEach(card => {
        card.addEventListener('click', () => {
            const logo = card.getAttribute('data-logo');
            if (!logo) return;
            const logoSelect = document.getElementById('logo');
            if (logoSelect) logoSelect.value = logo;
            updateLogoCardsUI(logo);
            store.update({ logo });
        });
    });

    /* Quick Style Presets Cards commented out
    document.querySelectorAll('.preset-card').forEach(card => {
        card.addEventListener('click', () => {
            const key = card.getAttribute('data-preset');
            const preset = PRESET_STYLES[key];
            if (!preset) return;
            Object.assign(currentDesign, preset);
            if (currentDesign.matchJerseyColors !== false) {
                currentDesign.shortsBaseColor = currentDesign.baseColor;
                currentDesign.shortsAccentColor = currentDesign.accentColor;
            }
            syncUI(currentDesign);
            applyDesign(currentDesign);
            sessionStorage.setItem('modelyx_editor_draft', JSON.stringify(currentDesign));
        });
    });
    */

    // Dropdown selectors fallback
    const patternSelect = document.getElementById('pattern');
    if (patternSelect) {
        patternSelect.addEventListener('change', e => {
            updatePatternCardsUI(e.target.value);
            store.update({ pattern: e.target.value });
        });
    }

    const logoSelect = document.getElementById('logo');
    if (logoSelect) {
        logoSelect.addEventListener('change', e => {
            updateLogoCardsUI(e.target.value);
            store.update({ logo: e.target.value });
        });
    }

    const logoUpload = document.getElementById('logoUpload');
    const logoUploadError = document.getElementById('logoUploadError');
    if (logoUpload) {
        logoUpload.addEventListener('change', e => {
            const file = e.target.files[0];
            if (!file) return;

            // Restrict to PNG only
            const isPNG = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
            if (!isPNG) {
                if (logoUploadError) {
                    logoUploadError.textContent = 'Error: Only PNG images are allowed!';
                    logoUploadError.classList.remove('hidden');
                }
                logoUpload.value = '';
                return;
            }

            if (logoUploadError) {
                logoUploadError.classList.add('hidden');
            }

            const reader = new FileReader();
            reader.onload = function (event) {
                const img = new Image();
                img.onload = function () {
                    const optCustom = document.getElementById('optCustomLogo');
                    if (optCustom) optCustom.style.display = 'block';

                    const cardCustom = document.getElementById('cardCustomLogo');
                    const customBadgeThumb = document.getElementById('customBadgeThumb');
                    const customBadgePlaceholder = document.getElementById('customBadgePlaceholder');
                    if (cardCustom) cardCustom.classList.remove('hidden');
                    if (customBadgeThumb) {
                        customBadgeThumb.src = event.target.result;
                        customBadgeThumb.classList.remove('hidden');
                    }
                    if (customBadgePlaceholder) customBadgePlaceholder.classList.add('hidden');

                    const logoSelect = document.getElementById('logo');
                    if (logoSelect) logoSelect.value = 'custom';

                    const logoSizeSlider = document.getElementById('logoSize');
                    if (logoSizeSlider) logoSizeSlider.value = 20;

                    const lblLogoSize = document.getElementById('lblLogoSize');
                    if (lblLogoSize) lblLogoSize.textContent = '20px';

                    updateLogoCardsUI('custom');
                    // logoSize must be tiny on initial load
                    store.update({ customLogoImage: img, logo: 'custom', logoSize: 20 });
                };
                img.src = event.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    const logoSizeSlider = document.getElementById('logoSize');
    if (logoSizeSlider) {
        logoSizeSlider.addEventListener('input', e => {
            const lbl = document.getElementById('lblLogoSize');
            if (lbl) lbl.textContent = e.target.value + 'px';
            store.update({ logoSize: parseInt(e.target.value) });
        });
    }

    document.getElementById('font').addEventListener('change', e => {
        const fontSearchInput = document.getElementById('customFontSearch');
        if (fontSearchInput) fontSearchInput.value = '';
        store.update({ font: e.target.value, customFont: '' });
    });

    document.getElementById('frontText').addEventListener('input', e => {
        store.update({ frontText: e.target.value });
    });

    document.getElementById('backName').addEventListener('input', e => {
        store.update({ backName: e.target.value });
    });

    document.getElementById('number').addEventListener('input', e => {
        store.update({ number: e.target.value });
    });

    document.getElementById('sponsorText').addEventListener('input', e => {
        store.update({ sponsorText: e.target.value });
    });

    const visibilityToggles = ['showFrontText', 'showFrontNumber', 'showBackText', 'showBackNumber', 'showSponsor'];
    visibilityToggles.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', e => {
                store.update({ [id]: e.target.checked });
            });
        }
    });

    // Material finish buttons (the 3D viewer applies the finish; autosave now remembers it)
    const finishes = ['matte', 'satin', 'metallic', 'carbon'];
    finishes.forEach(f => {
        const id = 'finish' + f.charAt(0).toUpperCase() + f.slice(1);
        const btn = document.getElementById(id);
        if (btn) {
            btn.addEventListener('click', () => {
                store.update({ finish: f });
                syncUI(currentDesign);
            });
        }
    });

    // Showroom environment buttons
    const showrooms = ['cyber', 'locker', 'stadium'];
    showrooms.forEach(s => {
        const id = 'env' + s.charAt(0).toUpperCase() + s.slice(1);
        const btn = document.getElementById(id);
        if (btn) {
            btn.addEventListener('click', () => {
                store.update({ showroom: s });
                syncUI(currentDesign);
            });
        }
    });

    // Animation UI removed — static T-pose only


    // Random design generator
    document.getElementById('randomBtn').addEventListener('click', () => {
        const rand = generateRandomDesign();
        store.replace({
            ...currentDesign,
            ...rand,
            frontText: rand.teamName || 'TEAM',
            backName: 'PLAYER',
            shortsBaseColor: rand.baseColor,
            shortsAccentColor: rand.accentColor,
            showFrontText: true,
            showFrontNumber: true,
            showBackText: true,
            showBackNumber: true,
            showSponsor: !!rand.sponsorText,
            ...DEFAULT_COORDS
        });
        syncUI(currentDesign);
        hideReasoning();
    });

    // AI Co-Pilot suggestion handler
    const aiBtn = document.getElementById('aiBtn');
    const aiTeamInput = document.getElementById('aiTeamInput');
    const aiBtnText = document.getElementById('aiBtnText');
    const aiLiveStatus = document.getElementById('aiLiveStatus');
    const aiLiveStatusText = document.getElementById('aiLiveStatusText');



    if (aiTeamInput) {
        aiTeamInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (aiBtn && !aiBtn.disabled) aiBtn.click();
            }
        });
    }

    // Conversational AI Co-Pilot State
    let aiChatHistory = [];

    function appendAIChatBubble(role, text, deltaTag = null) {
        const stream = document.getElementById('aiChatStream');
        if (!stream) return;
        if (stream.style.display === 'none') {
            stream.style.display = 'block';
            const btn = document.getElementById('btnToggleChatStream');
            if (btn) {
                btn.style.display = 'inline-block';
                btn.textContent = '− Fold';
            }
        }

        const isLight = document.documentElement.getAttribute('data-theme') === 'light' || (!document.documentElement.classList.contains('dark') && document.documentElement.getAttribute('data-theme') !== 'cyber' && document.documentElement.getAttribute('data-theme') !== 'emerald' && document.documentElement.getAttribute('data-theme') !== 'cobalt' && document.documentElement.getAttribute('data-theme') !== 'gold' && document.documentElement.getAttribute('data-theme') !== 'crimson');

        const bubbleWrap = document.createElement('div');
        if (role === 'user') {
            bubbleWrap.className = 'flex justify-end';
            bubbleWrap.innerHTML = `
                <div class="bg-violet-600 text-white rounded-xl rounded-tr-sm p-2 max-w-[85%] shadow text-[11px] leading-relaxed">
                    <p class="user-bubble-p" style="color:#ffffff !important;">${text.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
                </div>
            `;
        } else {
            bubbleWrap.className = 'flex gap-1.5 items-start';
            bubbleWrap.innerHTML = `
                <div class="w-5 h-5 rounded-full ${isLight ? 'bg-violet-100 text-violet-700' : 'bg-violet-600/30 text-violet-300'} flex items-center justify-center text-[10px] shrink-0 font-bold ai-avatar">AI</div>
                <div class="${isLight ? 'bg-slate-100 border border-slate-200 text-slate-900' : 'bg-slate-900 border border-slate-800 text-slate-100'} rounded-xl rounded-tl-sm p-2 max-w-[88%] shadow-sm space-y-1 text-[11px] leading-relaxed ai-bubble-card">
                    ${deltaTag ? `
                    <div class="flex items-center gap-1">
                        <span class="px-1.5 py-0.5 rounded text-[9px] font-bold ${isLight ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'} delta-badge">Delta Updated</span>
                        <span class="text-[9px] ${isLight ? 'text-emerald-700 font-bold' : 'text-emerald-400 font-medium'} font-mono delta-field">${deltaTag}</span>
                    </div>` : ''}
                    <p class="ai-reply-text ${isLight ? 'text-slate-900' : 'text-white'}" style="${isLight ? 'color:#0f172a !important; font-weight:500;' : 'color:#ffffff !important;'}">${text.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
                </div>
            `;
        }
        stream.appendChild(bubbleWrap);
        stream.scrollTop = stream.scrollHeight;
    }

    window.toggleAIChatStream = function() {
        const stream = document.getElementById('aiChatStream');
        const btn = document.getElementById('btnToggleChatStream');
        if (!stream) return;
        const isHidden = stream.style.display === 'none';
        stream.style.display = isHidden ? 'block' : 'none';
        if (btn) btn.textContent = isHidden ? '− Fold' : '+ Chat';
    };

    window.clearAIChat = function() {
        aiChatHistory = [];
        const stream = document.getElementById('aiChatStream');
        if (stream) {
            stream.innerHTML = '';
            stream.style.display = 'none';
        }
        const btn = document.getElementById('btnToggleChatStream');
        if (btn) btn.style.display = 'none';
        if (aiTeamInput) aiTeamInput.value = '';
    };

    window.sendAIQuickPrompt = function(promptText) {
        if (aiTeamInput) aiTeamInput.value = promptText;
        window.submitAIChat();
    };

    window.submitAIChat = async function() {
        const promptText = aiTeamInput ? aiTeamInput.value.trim() : '';
        if (!promptText) return;

        if (aiTeamInput) aiTeamInput.value = '';
        appendAIChatBubble('user', promptText);

        if (aiBtn) {
            aiBtn.disabled = true;
            aiBtn.classList.add('animate-pulse', 'opacity-80');
        }
        if (aiBtnText) aiBtnText.textContent = '...';

        const progressSteps = [
            '🧠 Analyzing command...',
            '🎨 Formulating delta update...',
            '📐 Structuring jersey graphics...',
            '✨ Synchronizing 3D textures...'
        ];
        let stepIndex = 0;
        if (aiLiveStatus) {
            aiLiveStatus.style.display = 'flex';
            if (aiLiveStatusText) aiLiveStatusText.textContent = progressSteps[0];
        }
        const statusTimer = setInterval(() => {
            stepIndex = (stepIndex + 1) % progressSteps.length;
            if (aiLiveStatusText) aiLiveStatusText.textContent = progressSteps[stepIndex];
        }, 500);

        try {
            const currentDesignContext = {
                gender: currentDesign.gender || 'male',
                jerseyType: currentDesign.jerseyType,
                baseColor: currentDesign.baseColor,
                accentColor: currentDesign.accentColor,
                tertiaryColor: currentDesign.tertiaryColor,
                pattern: currentDesign.pattern,
                logo: currentDesign.logo,
                font: currentDesign.font,
                finish: currentDesign.finish,
                showroom: currentDesign.showroom,
                frontText: currentDesign.frontText,
                backName: currentDesign.backName || 'PLAYER',
                number: currentDesign.number,
                sponsorText: currentDesign.sponsorText,
                matchJerseyColors: currentDesign.matchJerseyColors !== false,
                shortsBaseColor: currentDesign.shortsBaseColor || currentDesign.baseColor,
                shortsAccentColor: currentDesign.shortsAccentColor || currentDesign.accentColor
            };

            const res = await fetch('/ai/suggest', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: promptText,
                    team_name: promptText,
                    history: aiChatHistory,
                    current_design: currentDesignContext
                })
            });

            const suggestion = await res.json();

            if (res.ok && suggestion) {
                const targetGender = suggestion.gender || currentDesign.gender || 'male';

                // Merge updates into the design while strictly preserving custom coordinates & untouched properties.
                // A gender change makes the 3D viewer swap the model by itself.
                store.replace({
                    ...currentDesign,
                    gender: targetGender,
                    baseColor: suggestion.baseColor || currentDesign.baseColor,
                    accentColor: suggestion.accentColor || currentDesign.accentColor,
                    tertiaryColor: suggestion.tertiaryColor || currentDesign.tertiaryColor,
                    pattern: suggestion.pattern || currentDesign.pattern || 'none',
                    logo: suggestion.logo || currentDesign.logo || 'none',
                    font: suggestion.font || currentDesign.font || 'athletic',
                    finish: suggestion.finish || currentDesign.finish || 'matte',
                    showroom: suggestion.showroom || currentDesign.showroom || 'cyber',
                    frontText: suggestion.frontText || suggestion.teamName || currentDesign.frontText || 'TEAM',
                    backName: suggestion.backName || currentDesign.backName || 'PLAYER',
                    number: suggestion.number || currentDesign.number || '23',
                    sponsorText: (suggestion.sponsorText !== undefined && suggestion.sponsorText !== null) ? suggestion.sponsorText : currentDesign.sponsorText,
                    matchJerseyColors: suggestion.matchJerseyColors !== undefined ? suggestion.matchJerseyColors : (currentDesign.matchJerseyColors !== false),
                    shortsBaseColor: suggestion.shortsBaseColor || suggestion.baseColor || currentDesign.shortsBaseColor,
                    shortsAccentColor: suggestion.shortsAccentColor || suggestion.accentColor || currentDesign.shortsAccentColor,
                    showFrontText: true,
                    showFrontNumber: true,
                    showBackText: true,
                    showBackNumber: true,
                    showSponsor: !!(suggestion.sponsorText || currentDesign.sponsorText)
                });
                syncUI(currentDesign);

                aiChatHistory.push({ role: 'user', content: promptText });
                const replyText = suggestion.assistantReply || suggestion.reasoning || 'Design updated successfully!';
                aiChatHistory.push({ role: 'assistant', content: replyText });

                const appliedList = Array.isArray(suggestion.appliedChanges) && suggestion.appliedChanges.length > 0
                    ? suggestion.appliedChanges.join(', ')
                    : ([
                        (suggestion.frontText && suggestion.frontText !== currentDesignContext.frontText ? 'frontText' : null),
                        (suggestion.backName && suggestion.backName !== currentDesignContext.backName ? 'backName' : null)
                      ].filter(Boolean).join(', ') || null);

                appendAIChatBubble('assistant', replyText, appliedList);

                const isBackRequested = /back|player\s+name|player\s+text/i.test(promptText) || (appliedList && appliedList.includes('backName'));
                const isFrontRequested = /front|team|titan/i.test(promptText) || (appliedList && (appliedList.includes('frontText') || appliedList.includes('teamName')));
                if (isBackRequested) {
                    setCameraAngle('back');
                    const btnCamBack = document.getElementById('btnCamBack');
                    if (btnCamBack && typeof setActiveCamBtn === 'function') setActiveCamBtn(btnCamBack);
                } else if (isFrontRequested) {
                    setCameraAngle('front');
                    const btnCamFront = document.getElementById('btnCamFront');
                    if (btnCamFront && typeof setActiveCamBtn === 'function') setActiveCamBtn(btnCamFront);
                } else if (typeof triggerShowcaseSpin === 'function') {
                    triggerShowcaseSpin(2400);
                }
            } else {
                appendAIChatBubble('assistant', 'Sorry, I had trouble formulating that change. Could you try rephrasing?');
            }
        } catch (err) {
            console.error(err);
            appendAIChatBubble('assistant', 'Network issue communicating with Co-Pilot.');
        } finally {
            clearInterval(statusTimer);
            if (aiLiveStatus) aiLiveStatus.style.display = 'none';
            if (aiBtn) {
                aiBtn.disabled = false;
                aiBtn.classList.remove('animate-pulse', 'opacity-80');
            }
            if (aiBtnText) aiBtnText.textContent = 'Send';
        }
    };

    if (aiBtn) {
        aiBtn.addEventListener('click', (e) => {
            e.preventDefault();
            window.submitAIChat();
        });
    }

    const fontSizeFrontNumber = document.getElementById('fontSizeFrontNumber');
    if (fontSizeFrontNumber) {
        fontSizeFrontNumber.addEventListener('input', e => {
            const lbl = document.getElementById('lblFrontNumberSize');
            if (lbl) lbl.textContent = e.target.value + 'px';
            store.update({ frontNumberSize: parseInt(e.target.value) });
        });
    }

    const fontSizeBackNumber = document.getElementById('fontSizeBackNumber');
    if (fontSizeBackNumber) {
        fontSizeBackNumber.addEventListener('input', e => {
            const lbl = document.getElementById('lblBackNumberSize');
            if (lbl) lbl.textContent = e.target.value + 'px';
            store.update({ backNumberSize: parseInt(e.target.value) });
        });
    }

    const outlineWeight = document.getElementById('outlineWeight');
    if (outlineWeight) {
        outlineWeight.addEventListener('input', e => {
            const lbl = document.getElementById('lblOutlineWeight');
            if (lbl) lbl.textContent = e.target.value + 'px';
            store.update({ outlineWeight: parseInt(e.target.value) });
        });
    }

    const fontSearchInput = document.getElementById('customFontSearch');
    const fontResultsContainer = document.getElementById('fontSearchResults');

    if (fontSearchInput && fontResultsContainer) {
        const renderFontResults = (query) => {
            fontResultsContainer.innerHTML = '';
            let matches = [];
            const cleanQuery = query.trim().toLowerCase();

            if (!cleanQuery) {
                const popular = ['Pacifico', 'Montserrat', 'Roboto', 'Lobster', 'Open Sans', 'Playfair Display', 'Oswald', 'Anton', 'Righteous', 'Poppins'];
                matches = popular;
            } else {
                matches = GOOGLE_FONTS.filter(f => f.toLowerCase().includes(cleanQuery)).slice(0, 15);
            }

            if (matches.length === 0) {
                const noResult = document.createElement('div');
                noResult.className = 'px-4 py-2.5 text-xs text-slate-500 italic';
                noResult.textContent = 'No matching fonts';
                fontResultsContainer.appendChild(noResult);
            } else {
                matches.forEach(font => {
                    const item = document.createElement('div');
                    item.className = 'px-4 py-2.5 text-xs text-white hover:bg-indigo-600 hover:text-white cursor-pointer transition';
                    item.textContent = font;
                    item.style.fontFamily = `"${font}", sans-serif`;

                    loadGoogleFont(font);

                    item.addEventListener('click', () => {
                        fontSearchInput.value = font;
                        loadGoogleFont(font);
                        store.update({ customFont: font });
                        fontResultsContainer.classList.add('hidden');
                    });
                    fontResultsContainer.appendChild(item);
                });
            }
            fontResultsContainer.classList.remove('hidden');
        };

        fontSearchInput.addEventListener('focus', () => {
            renderFontResults(fontSearchInput.value);
        });

        fontSearchInput.addEventListener('input', e => {
            renderFontResults(e.target.value);
        });

        document.addEventListener('click', e => {
            if (!fontSearchInput.contains(e.target) && !fontResultsContainer.contains(e.target)) {
                fontResultsContainer.classList.add('hidden');
            }
        });
    }

    const canvasFront = document.getElementById('canvasFront2D');
    if (canvasFront) {
        bindDragEvents(canvasFront, 'front');
    }
    const canvasBack = document.getElementById('canvasBack2D');
    if (canvasBack) {
        bindDragEvents(canvasBack, 'back');
    }

    // 3D Model Skin Tone Swatches
    setupSkinToneControls();

    const btn2D = document.getElementById('btnView2D');
    const btn3D = document.getElementById('btnView3D');
    const viewport2D = document.getElementById('viewport2D');
    const viewport3D = document.getElementById('viewport3D');
    const sidebarSkinSection = document.getElementById('sidebarSkinSection');

    if (btn2D && btn3D && viewport2D && viewport3D) {
        const controls2D = document.getElementById('controls2DViews');
        btn2D.addEventListener('click', () => {
            btn2D.className = 'px-4 py-2 text-xs font-bold rounded-lg bg-indigo-600 text-white transition';
            btn3D.className = 'px-4 py-2 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition';
            viewport2D.classList.remove('hidden');
            viewport3D.classList.add('hidden');
            if (controls2D) controls2D.classList.remove('hidden');
            if (sidebarSkinSection) sidebarSkinSection.classList.add('hidden');
        });

        btn3D.addEventListener('click', () => {
            btn3D.className = 'px-4 py-2 text-xs font-bold rounded-lg bg-indigo-600 text-white transition';
            btn2D.className = 'px-4 py-2 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition';
            viewport3D.classList.remove('hidden');
            viewport2D.classList.add('hidden');
            if (controls2D) controls2D.classList.add('hidden');
            if (sidebarSkinSection) sidebarSkinSection.classList.remove('hidden');
            setTimeout(() => {
                window.dispatchEvent(new Event('resize'));
                fitCameraToObject();
            }, 60);
        });
    }

    // 2D View Selector Toolbar (All / Front / Side / Back)
    const btn2DAll = document.getElementById('btn2DAll');
    const btn2DFront = document.getElementById('btn2DFront');
    const btn2DSide = document.getElementById('btn2DSide');
    const btn2DBack = document.getElementById('btn2DBack');
    const card2DFront = document.getElementById('card2DFront');
    const card2DSide = document.getElementById('card2DSide');
    const card2DBack = document.getElementById('card2DBack');

    function setActive2DTab(activeBtn) {
        [btn2DAll, btn2DFront, btn2DSide, btn2DBack].forEach(btn => {
            if (btn) {
                if (btn === activeBtn) {
                    btn.className = 'px-3 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 text-white transition';
                } else {
                    btn.className = 'px-3 py-1.5 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition';
                }
            }
        });
    }

    if (btn2DAll) {
        btn2DAll.addEventListener('click', () => {
            setActive2DTab(btn2DAll);
            if (card2DFront) card2DFront.classList.remove('hidden');
            if (card2DSide) card2DSide.classList.remove('hidden');
            if (card2DBack) card2DBack.classList.remove('hidden');
        });
    }
    if (btn2DFront) {
        btn2DFront.addEventListener('click', () => {
            setActive2DTab(btn2DFront);
            if (card2DFront) card2DFront.classList.remove('hidden');
            if (card2DSide) card2DSide.classList.add('hidden');
            if (card2DBack) card2DBack.classList.add('hidden');
        });
    }
    if (btn2DSide) {
        btn2DSide.addEventListener('click', () => {
            setActive2DTab(btn2DSide);
            if (card2DFront) card2DFront.classList.add('hidden');
            if (card2DSide) card2DSide.classList.remove('hidden');
            if (card2DBack) card2DBack.classList.add('hidden');
        });
    }
    if (btn2DBack) {
        btn2DBack.addEventListener('click', () => {
            setActive2DTab(btn2DBack);
            if (card2DFront) card2DFront.classList.add('hidden');
            if (card2DSide) card2DSide.classList.add('hidden');
            if (card2DBack) card2DBack.classList.remove('hidden');
        });
    }

    // 3D Quick Camera Angle Controls
    const btnCamFront = document.getElementById('btnCamFront');
    const btnCamLeft = document.getElementById('btnCamLeft');
    const btnCamRight = document.getElementById('btnCamRight');
    const btnCamBack = document.getElementById('btnCamBack');

    function setActiveCamBtn(activeBtn) {
        [btnCamFront, btnCamLeft, btnCamRight, btnCamBack].forEach(btn => {
            if (btn) {
                if (btn === activeBtn) {
                    btn.className = 'px-2.5 py-1 text-xs font-bold rounded-lg bg-indigo-600 text-white transition';
                } else {
                    btn.className = 'px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 transition';
                }
            }
        });
    }

    if (btnCamFront) {
        btnCamFront.addEventListener('click', () => {
            setActiveCamBtn(btnCamFront);
            setCameraAngle('front');
        });
    }
    if (btnCamLeft) {
        btnCamLeft.addEventListener('click', () => {
            setActiveCamBtn(btnCamLeft);
            setCameraAngle('left');
        });
    }
    if (btnCamRight) {
        btnCamRight.addEventListener('click', () => {
            setActiveCamBtn(btnCamRight);
            setCameraAngle('right');
        });
    }
    if (btnCamBack) {
        btnCamBack.addEventListener('click', () => {
            setActiveCamBtn(btnCamBack);
            setCameraAngle('back');
        });
    }

    // 3D Camera Focus Controls (Full Body / Jersey / Shorts)
    const btnFocusFull = document.getElementById('btnFocusFull');
    const btnFocusJersey = document.getElementById('btnFocusJersey');
    const btnFocusShorts = document.getElementById('btnFocusShorts');

    function setActiveFocusBtn(focusId) {
        [
            { btn: btnFocusFull, id: 'full' },
            { btn: btnFocusJersey, id: 'jersey' },
            { btn: btnFocusShorts, id: 'shorts' }
        ].forEach(({ btn, id }) => {
            if (btn) {
                if (focusId === id) {
                    btn.className = 'px-2.5 py-1 text-xs font-bold rounded-lg bg-indigo-600 text-white transition';
                } else {
                    btn.className = 'px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 transition';
                }
            }
        });
    }
    window._setActiveFocusBtn = setActiveFocusBtn;

    function updatePieceUI(piece) {
        const cleanPiece = VIEW_PIECES.includes(piece) ? piece : 'full';
        store.update({ viewPiece: cleanPiece }); // 2D switches layout strategy; autosave persists it
        try {
            sessionStorage.setItem('modelyx_product_chosen', cleanPiece);
        } catch (e) {}

        [
            { btn: btnPieceFull, id: 'full' },
            { btn: btnPieceJersey, id: 'jersey' },
            { btn: btnPieceShorts, id: 'shorts' }
        ].forEach(({ btn, id }) => {
            if (btn) {
                if (cleanPiece === id) {
                    btn.className = 'px-3 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 text-white transition';
                } else {
                    btn.className = 'px-3 py-1.5 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition';
                }
            }
        });

        // Sync sidebar piece selector buttons
        const sideBtnPieceFull = document.getElementById('sideBtnPieceFull');
        const sideBtnPieceJersey = document.getElementById('sideBtnPieceJersey');
        const sideBtnPieceShorts = document.getElementById('sideBtnPieceShorts');
        const lblOutfitPiece = document.getElementById('lblOutfitPiece');

        [
            { btn: sideBtnPieceFull, id: 'full' },
            { btn: sideBtnPieceJersey, id: 'jersey' },
            { btn: sideBtnPieceShorts, id: 'shorts' }
        ].forEach(({ btn, id }) => {
            if (btn) {
                if (cleanPiece === id) {
                    btn.className = 'flex flex-col items-center justify-center p-2 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
                } else {
                    btn.className = 'flex flex-col items-center justify-center p-2 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
                }
            }
        });

        if (lblOutfitPiece) {
            lblOutfitPiece.textContent = (cleanPiece === 'shorts') ? 'Shorts Only' : ((cleanPiece === 'jersey') ? 'Jersey Only' : 'Full Kit');
        }

        if (typeof window._syncOrderModalPieceUI === 'function') {
            window._syncOrderModalPieceUI(cleanPiece);
        }

        setActiveFocusBtn(cleanPiece);
        setCameraFocus(cleanPiece);
        if (typeof window.updatePrice === 'function') {
            window.updatePrice();
        }
        if (typeof window.renderTeamRosterUI === 'function') {
            window.renderTeamRosterUI();
        }
    }
    window._updatePieceUI = updatePieceUI;

    if (btnFocusFull) {
        btnFocusFull.addEventListener('click', () => {
            updatePieceUI('full');
        });
    }
    if (btnFocusJersey) {
        btnFocusJersey.addEventListener('click', () => {
            updatePieceUI('jersey');
        });
    }
    if (btnFocusShorts) {
        btnFocusShorts.addEventListener('click', () => {
            updatePieceUI('shorts');
        });
    }

    if (btnPieceFull) btnPieceFull.addEventListener('click', () => updatePieceUI('full'));
    if (btnPieceJersey) btnPieceJersey.addEventListener('click', () => updatePieceUI('jersey'));
    if (btnPieceShorts) btnPieceShorts.addEventListener('click', () => updatePieceUI('shorts'));

    const sideBtnPieceFull = document.getElementById('sideBtnPieceFull');
    const sideBtnPieceJersey = document.getElementById('sideBtnPieceJersey');
    const sideBtnPieceShorts = document.getElementById('sideBtnPieceShorts');
    if (sideBtnPieceFull) sideBtnPieceFull.addEventListener('click', () => updatePieceUI('full'));
    if (sideBtnPieceJersey) sideBtnPieceJersey.addEventListener('click', () => updatePieceUI('jersey'));
    if (sideBtnPieceShorts) sideBtnPieceShorts.addEventListener('click', () => updatePieceUI('shorts'));

    // Shorts Customization Controls
    const cbMatchJersey = document.getElementById('matchJerseyColors');
    const customShortsContainer = document.getElementById('customShortsColorsContainer');
    if (cbMatchJersey) {
        cbMatchJersey.addEventListener('change', e => {
            const matchJerseyColors = e.target.checked;
            if (matchJerseyColors) {
                if (customShortsContainer) customShortsContainer.classList.add('hidden');
                // the store's shorts-colour rule copies the jersey colours across
                store.update({ matchJerseyColors });
            } else {
                if (customShortsContainer) customShortsContainer.classList.remove('hidden');
                const baseIn = document.getElementById('shortsBaseColor');
                const accIn = document.getElementById('shortsAccentColor');
                const patch = { matchJerseyColors };
                if (baseIn) patch.shortsBaseColor = baseIn.value;
                if (accIn) patch.shortsAccentColor = accIn.value;
                store.update(patch);
            }
        });
    }

    const shortsBaseInput = document.getElementById('shortsBaseColor');
    if (shortsBaseInput) {
        shortsBaseInput.addEventListener('input', e => {
            store.update({ shortsBaseColor: e.target.value });
        });
    }

    const shortsAccentInput = document.getElementById('shortsAccentColor');
    if (shortsAccentInput) {
        shortsAccentInput.addEventListener('input', e => {
            store.update({ shortsAccentColor: e.target.value });
        });
    }

    const cbShortsLogo = document.getElementById('showShortsLogo');
    if (cbShortsLogo) {
        cbShortsLogo.addEventListener('change', e => {
            store.update({ showShortsLogo: e.target.checked });
        });
    }

    const cbShortsNumber = document.getElementById('showShortsNumber');
    if (cbShortsNumber) {
        cbShortsNumber.addEventListener('change', e => {
            store.update({ showShortsNumber: e.target.checked });
        });
    }

    // Shorts Number Size Slider
    const sliderShortsNumberSize = document.getElementById('shortsNumberSize');
    const lblShortsNumberSize = document.getElementById('lblShortsNumberSize');
    if (sliderShortsNumberSize) {
        sliderShortsNumberSize.addEventListener('input', e => {
            store.update({ shortsNumberSize: parseInt(e.target.value, 10) });
            if (lblShortsNumberSize) lblShortsNumberSize.textContent = `${currentDesign.shortsNumberSize}px`;
        });
    }

    // Shorts Crest Logo Size Slider
    const sliderShortsLogoSize = document.getElementById('shortsLogoSize');
    const lblShortsLogoSize = document.getElementById('lblShortsLogoSize');
    if (sliderShortsLogoSize) {
        sliderShortsLogoSize.addEventListener('input', e => {
            store.update({ shortsLogoSize: parseInt(e.target.value, 10) });
            if (lblShortsLogoSize) lblShortsLogoSize.textContent = `${currentDesign.shortsLogoSize}px`;
        });
    }

    // Shorts Custom Text / Wordmark Controls
    const cbShortsText = document.getElementById('showShortsText');
    const shortsTextContainer = document.getElementById('shortsTextContainer');
    if (cbShortsText) {
        cbShortsText.addEventListener('change', e => {
            store.update({ showShortsText: e.target.checked });
            if (shortsTextContainer) {
                if (currentDesign.showShortsText) shortsTextContainer.classList.remove('hidden');
                else shortsTextContainer.classList.add('hidden');
            }
        });
    }

    const inputShortsText = document.getElementById('shortsText');
    if (inputShortsText) {
        inputShortsText.addEventListener('input', e => {
            store.update({ shortsText: e.target.value });
        });
    }

    const sliderShortsTextSize = document.getElementById('shortsTextSize');
    const lblShortsTextSize = document.getElementById('lblShortsTextSize');
    if (sliderShortsTextSize) {
        sliderShortsTextSize.addEventListener('input', e => {
            store.update({ shortsTextSize: parseInt(e.target.value, 10) });
            if (lblShortsTextSize) lblShortsTextSize.textContent = `${currentDesign.shortsTextSize}px`;
        });
    }

    // Reset Shorts Element Positions & Sizes Button
    const SHORTS_LAYOUT_KEYS = [
        'shortsNumberX', 'shortsNumberY', 'shortsNumberSize',
        'shortsLogoX', 'shortsLogoY', 'shortsLogoSize',
        'shortsTextX', 'shortsTextY', 'shortsTextSize',
        'shortsBackNumberX', 'shortsBackNumberY', 'shortsBackNumberSize',
        'shortsBackTextX', 'shortsBackTextY', 'shortsBackTextSize'
    ];
    const btnResetShortsPositions = document.getElementById('btnResetShortsPositions');
    if (btnResetShortsPositions) {
        btnResetShortsPositions.addEventListener('click', () => {
            store.update(Object.fromEntries(SHORTS_LAYOUT_KEYS.map(key => [key, DEFAULT_COORDS[key]])));
            syncUI(currentDesign);
        });
    }

    const btnSidebarFocusShorts = document.getElementById('btnSidebarFocusShorts');
    if (btnSidebarFocusShorts) {
        btnSidebarFocusShorts.addEventListener('click', () => {
            const btn3D = document.getElementById('btnView3D');
            if (btn3D) btn3D.click();
            setCameraFocus('shorts');
            setActiveFocusBtn(currentDesign.viewPiece || 'full');
        });
    }
}

function setupSkinToneControls() {
    const toolbarContainer = document.getElementById('skinSwatchesContainer');
    const sidebarContainer = document.getElementById('sidebarSkinContainer');
    const lblActiveSkin = document.getElementById('lblActiveSkin');

    function updateActiveSwatches(activeKey) {
        const resolved = PRESET_SKINS[activeKey] ? activeKey : (activeKey === 'obsidian' ? 'black' : (activeKey === 'matte-white' ? 'white' : (activeKey === 'cyber-chrome' ? 'grey' : 'black')));
        if (currentDesign.skinTone !== resolved) {
            store.update({ skinTone: resolved }); // normalises legacy skin keys from old drafts
        }
        const skinObj = PRESET_SKINS[resolved] || PRESET_SKINS['black'];
        if (lblActiveSkin) {
            lblActiveSkin.textContent = skinObj.name;
        }

        document.querySelectorAll('.skin-swatch-btn').forEach(btn => {
            const isMatch = btn.getAttribute('data-skin-id') === resolved;
            const isToolbar = !!btn.closest('#skinSwatchesContainer');
            const sizeClass = isToolbar ? 'w-5 h-5' : 'w-6 h-6';
            if (isMatch) {
                btn.className = `skin-swatch-btn ${sizeClass} rounded-full border-2 border-white ring-2 ring-indigo-500 scale-110 shadow-md shadow-indigo-500/50 transition-all cursor-pointer relative flex-shrink-0`;
            } else {
                btn.className = `skin-swatch-btn ${sizeClass} rounded-full border border-slate-600/80 hover:border-slate-400 hover:scale-105 transition-all cursor-pointer relative opacity-90 hover:opacity-100 flex-shrink-0`;
            }
        });
    }

    function renderSwatchesIn(container, isToolbar = false) {
        if (!container) return;
        container.innerHTML = '';
        const sizeClass = isToolbar ? 'w-5 h-5' : 'w-6 h-6';
        Object.values(PRESET_SKINS).forEach(skin => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-skin-id', skin.id);
            btn.title = skin.name;
            btn.style.backgroundColor = skin.preview;
            const isMatch = (currentDesign.skinTone || 'black') === skin.id;
            btn.className = isMatch
                ? `skin-swatch-btn ${sizeClass} rounded-full border-2 border-white ring-2 ring-indigo-500 scale-110 shadow-md shadow-indigo-500/50 transition-all cursor-pointer relative flex-shrink-0`
                : `skin-swatch-btn ${sizeClass} rounded-full border border-slate-600/80 hover:border-slate-400 hover:scale-105 transition-all cursor-pointer relative opacity-90 hover:opacity-100 flex-shrink-0`;

            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                store.update({ skinTone: skin.id }); // 3D mannequin updates and the choice is now saved
                updateActiveSwatches(skin.id);
            });
            container.appendChild(btn);
        });
    }

    renderSwatchesIn(toolbarContainer, true);
    renderSwatchesIn(sidebarContainer, false);
    window._updateActiveSkinSwatches = updateActiveSwatches;
}

/**
 * Legacy entry point (also exposed as window.applyDesign). Renders synchronously.
 *  - the live design: re-broadcast it (callers may have mutated it directly) and draw now;
 *  - any other object: a throwaway preview (e.g. a roster player) — drawn, never saved.
 * New code should call `store.update({...})` instead.
 */
function applyDesign(design = currentDesign) {
    if (!kitRenderer) return;
    if (!design || design === currentDesign) {
        store.touch();
        kitRenderer.flush();
    } else {
        kitRenderer.renderPreview(design);
    }
}

function syncUI(design) {
    const gender = design.gender || 'male';
    const genderMale = document.getElementById('genderMale');
    const genderFemale = document.getElementById('genderFemale');
    const lblGender = document.getElementById('lblGender');
    const badge2D = document.getElementById('badge2DGender');
    if (gender === 'female') {
        if (genderFemale) genderFemale.className = 'flex items-center justify-center gap-1.5 p-2.5 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
        if (genderMale) genderMale.className = 'flex items-center justify-center gap-1.5 p-2.5 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
        if (lblGender) lblGender.textContent = "Women's";
        if (badge2D) {
            badge2D.className = 'px-2.5 py-1 text-xs font-bold rounded-lg bg-pink-500/20 text-pink-300 border border-pink-500/40 flex items-center gap-1 shadow-sm shadow-pink-500/20';
            badge2D.innerHTML = '👩 Women\'s Fit';
        }
    } else {
        if (genderMale) genderMale.className = 'flex items-center justify-center gap-1.5 p-2.5 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
        if (genderFemale) genderFemale.className = 'flex items-center justify-center gap-1.5 p-2.5 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
        if (lblGender) lblGender.textContent = "Men's";
        if (badge2D) {
            badge2D.className = 'px-2.5 py-1 text-xs font-bold rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 flex items-center gap-1 shadow-sm shadow-indigo-500/20';
            badge2D.innerHTML = '👨 Men\'s Fit';
        }
    }
    if (typeof window._syncFabricUI === 'function') {
        window._syncFabricUI(design.fabricType || 'Dri-FIT');
    }

    const jType = design.jerseyType || 'sleeveless';
    const typeSleeveless = document.getElementById('typeSleeveless');
    const typeTshirt = document.getElementById('typeTshirt');
    const lblJerseyType = document.getElementById('lblJerseyType');
    if (jType === 'tshirt') {
        if (typeTshirt) typeTshirt.className = 'flex flex-col items-center justify-center p-2.5 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
        if (typeSleeveless) typeSleeveless.className = 'flex flex-col items-center justify-center p-2.5 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
        if (lblJerseyType) lblJerseyType.textContent = 'T-Shirt (Sleeved)';
    } else {
        if (typeSleeveless) typeSleeveless.className = 'flex flex-col items-center justify-center p-2.5 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
        if (typeTshirt) typeTshirt.className = 'flex flex-col items-center justify-center p-2.5 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
        if (lblJerseyType) lblJerseyType.textContent = 'Sleeveless';
    }

    document.getElementById('baseColor').value = design.baseColor;
    document.getElementById('accentColor').value = design.accentColor;
    document.getElementById('tertiaryColor').value = design.tertiaryColor || '#ffffff';
    syncScannedColorUI();
    const setChecked = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.checked = !!val;
    };
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val || '';
    };

    setVal('frontText', design.frontText);
    setVal('backName', design.backName);
    setVal('number', design.number);
    setVal('sponsorText', design.sponsorText);
    setVal('pattern', design.pattern);
    setVal('logo', design.logo || 'none');

    if (window._updatePatternCardsUI) {
        window._updatePatternCardsUI(design.pattern);
    }
    if (window._updateLogoCardsUI) {
        window._updateLogoCardsUI(design.logo || 'none');
    }

    const optCustom = document.getElementById('optCustomLogo');
    if (optCustom) {
        optCustom.style.display = design.customLogoImage ? 'block' : 'none';
    }
    const cardCustom = document.getElementById('cardCustomLogo');
    if (cardCustom) {
        if (design.customLogoImage) {
            cardCustom.classList.remove('hidden');
            const customBadgeThumb = document.getElementById('customBadgeThumb');
            const customBadgePlaceholder = document.getElementById('customBadgePlaceholder');
            if (customBadgeThumb && design.customLogoImage.src) {
                customBadgeThumb.src = design.customLogoImage.src;
                customBadgeThumb.classList.remove('hidden');
                if (customBadgePlaceholder) customBadgePlaceholder.classList.add('hidden');
            }
        }
    }

    const logoSizeVal = design.logoSize !== undefined ? design.logoSize : 60;
    const logoSizeSlider = document.getElementById('logoSize');
    if (logoSizeSlider) {
        logoSizeSlider.value = logoSizeVal;
    }
    const lblLogoSize = document.getElementById('lblLogoSize');
    if (lblLogoSize) {
        lblLogoSize.textContent = logoSizeVal + 'px';
    }

    setVal('font', design.font || 'athletic');
    setChecked('showFrontText', design.showFrontText);
    setChecked('showFrontNumber', design.showFrontNumber);
    setChecked('showBackText', design.showBackText);
    setChecked('showBackNumber', design.showBackNumber);
    setChecked('showSponsor', design.showSponsor);

    const customFontInput = document.getElementById('customFontSearch');
    if (customFontInput) {
        customFontInput.value = design.customFont || '';
    }

    const frontSizeVal = design.frontNumberSize !== undefined ? design.frontNumberSize : (design.numberSize || 140);
    const fontSizeFrontNumber = document.getElementById('fontSizeFrontNumber');
    if (fontSizeFrontNumber) {
        fontSizeFrontNumber.value = frontSizeVal;
    }
    const lblFrontNumberSize = document.getElementById('lblFrontNumberSize');
    if (lblFrontNumberSize) {
        lblFrontNumberSize.textContent = frontSizeVal + 'px';
    }

    const backSizeVal = design.backNumberSize !== undefined ? design.backNumberSize : (design.numberSize || 140);
    const fontSizeBackNumber = document.getElementById('fontSizeBackNumber');
    if (fontSizeBackNumber) {
        fontSizeBackNumber.value = backSizeVal;
    }
    const lblBackNumberSize = document.getElementById('lblBackNumberSize');
    if (lblBackNumberSize) {
        lblBackNumberSize.textContent = backSizeVal + 'px';
    }

    const outlineVal = design.outlineWeight !== undefined ? design.outlineWeight : 8;
    const outlineWeight = document.getElementById('outlineWeight');
    if (outlineWeight) {
        outlineWeight.value = outlineVal;
    }
    const lblOutlineWeight = document.getElementById('lblOutlineWeight');
    if (lblOutlineWeight) {
        lblOutlineWeight.textContent = outlineVal + 'px';
    }

    // Sync active/inactive state styles on finish buttons
    const finishes = ['matte', 'satin', 'metallic', 'carbon'];
    finishes.forEach(f => {
        const id = 'finish' + f.charAt(0).toUpperCase() + f.slice(1);
        const btn = document.getElementById(id);
        if (btn) {
            if (f === design.finish) {
                btn.className = 'bg-indigo-600 text-white font-bold py-2 rounded-lg text-[10px] transition';
            } else {
                btn.className = 'bg-slate-700 hover:bg-slate-650 text-slate-300 font-bold py-2 rounded-lg text-[10px] transition';
            }
        }
    });

    // Sync active/inactive state styles on showroom buttons
    const showrooms = ['cyber', 'locker', 'stadium'];
    showrooms.forEach(s => {
        const id = 'env' + s.charAt(0).toUpperCase() + s.slice(1);
        const btn = document.getElementById(id);
        if (btn) {
            if (s === design.showroom) {
                btn.className = 'bg-indigo-600 text-white font-bold py-2 rounded-xl text-xs transition border border-indigo-400/30';
            } else {
                btn.className = 'bg-slate-700 hover:bg-slate-650 text-slate-300 font-bold py-2 rounded-xl text-xs transition';
            }
        }
    });

    if (window._updateActiveSkinSwatches) {
        window._updateActiveSkinSwatches(design.skinTone || 'black');
    }

    // Sync Shorts Controls
    setChecked('matchJerseyColors', design.matchJerseyColors !== false);
    const customShortsContainer = document.getElementById('customShortsColorsContainer');
    if (customShortsContainer) {
        if (design.matchJerseyColors !== false) {
            customShortsContainer.classList.add('hidden');
        } else {
            customShortsContainer.classList.remove('hidden');
        }
    }
    setVal('shortsBaseColor', design.shortsBaseColor || design.baseColor);
    setVal('shortsAccentColor', design.shortsAccentColor || design.accentColor);
    setChecked('showShortsLogo', design.showShortsLogo !== false);
    setChecked('showShortsNumber', design.showShortsNumber !== false);

    // Shorts sizes & labels
    const sNumSize = design.shortsNumberSize !== undefined ? design.shortsNumberSize : 54;
    setVal('shortsNumberSize', sNumSize);
    const lblShortsNumberSize = document.getElementById('lblShortsNumberSize');
    if (lblShortsNumberSize) lblShortsNumberSize.textContent = `${sNumSize}px`;

    const sLogoSize = design.shortsLogoSize !== undefined ? design.shortsLogoSize : 46;
    setVal('shortsLogoSize', sLogoSize);
    const lblShortsLogoSize = document.getElementById('lblShortsLogoSize');
    if (lblShortsLogoSize) lblShortsLogoSize.textContent = `${sLogoSize}px`;

    // Shorts text
    setChecked('showShortsText', !!design.showShortsText);
    const shortsTextContainer = document.getElementById('shortsTextContainer');
    if (shortsTextContainer) {
        if (design.showShortsText) shortsTextContainer.classList.remove('hidden');
        else shortsTextContainer.classList.add('hidden');
    }
    setVal('shortsText', design.shortsText || '');
    const sTextSize = design.shortsTextSize !== undefined ? design.shortsTextSize : 32;
    setVal('shortsTextSize', sTextSize);
    const lblShortsTextSize = document.getElementById('lblShortsTextSize');
    if (lblShortsTextSize) lblShortsTextSize.textContent = `${sTextSize}px`;

    // Sync active piece buttons
    const activePiece = design.viewPiece || 'full';
    const btnPieceFull = document.getElementById('btnPieceFull');
    const btnPieceJersey = document.getElementById('btnPieceJersey');
    const btnPieceShorts = document.getElementById('btnPieceShorts');
    [
        { btn: btnPieceFull, id: 'full' },
        { btn: btnPieceJersey, id: 'jersey' },
        { btn: btnPieceShorts, id: 'shorts' }
    ].forEach(({ btn, id }) => {
        if (btn) {
            if (activePiece === id) {
                btn.className = 'px-3 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 text-white transition';
            } else {
                btn.className = 'px-3 py-1.5 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition';
            }
        }
    });

    const sideBtnPieceFull = document.getElementById('sideBtnPieceFull');
    const sideBtnPieceJersey = document.getElementById('sideBtnPieceJersey');
    const sideBtnPieceShorts = document.getElementById('sideBtnPieceShorts');
    const lblOutfitPiece = document.getElementById('lblOutfitPiece');
    [
        { btn: sideBtnPieceFull, id: 'full' },
        { btn: sideBtnPieceJersey, id: 'jersey' },
        { btn: sideBtnPieceShorts, id: 'shorts' }
    ].forEach(({ btn, id }) => {
        if (btn) {
            if (activePiece === id) {
                btn.className = 'flex flex-col items-center justify-center p-2 rounded-xl text-xs font-bold transition border bg-indigo-600 border-indigo-400/50 text-white shadow-md shadow-indigo-900/30 cursor-pointer';
            } else {
                btn.className = 'flex flex-col items-center justify-center p-2 rounded-xl text-xs font-bold transition border bg-slate-700/80 hover:bg-slate-700 border-slate-600/50 text-slate-300 cursor-pointer';
            }
        }
    });
    if (lblOutfitPiece) {
        lblOutfitPiece.textContent = (activePiece === 'shorts') ? 'Shorts Only' : ((activePiece === 'jersey') ? 'Jersey Only' : 'Full Kit');
    }
}

function syncScannedColorUI() {
    const scannedColor = localStorage.getItem('modelyx_color');
    const scannedAccent = localStorage.getItem('modelyx_accent_color');
    const scannedContainer = document.getElementById('scannedColorContainer');
    if (scannedContainer) {
        if (scannedColor) {
            scannedContainer.classList.remove('hidden');
            scannedContainer.classList.add('flex');
            const swatch = document.getElementById('scannedColorSwatch');
            const accentSwatch = document.getElementById('scannedAccentSwatch');
            const hexLabel = document.getElementById('lblScannedHex');
            if (swatch) swatch.style.backgroundColor = scannedColor;
            if (accentSwatch) {
                if (scannedAccent) {
                    accentSwatch.style.backgroundColor = scannedAccent;
                    accentSwatch.classList.remove('hidden');
                } else {
                    accentSwatch.classList.add('hidden');
                }
            }
            if (hexLabel) {
                hexLabel.textContent = scannedAccent ? `${scannedColor} + ${scannedAccent}` : scannedColor;
            }
        } else {
            scannedContainer.classList.add('hidden');
            scannedContainer.classList.remove('flex');
        }
    }
}

function showReasoning(text) {
    const el = document.getElementById('aiReasoning');
    const wrapper = document.getElementById('aiReasoningWrapper');
    if (el) {
        el.textContent = text;
        el.style.display = 'block';
    }
    if (wrapper) {
        wrapper.style.display = 'block';
    }
}

function hideReasoning() {
    const el = document.getElementById('aiReasoning');
    const wrapper = document.getElementById('aiReasoningWrapper');
    if (el) {
        el.style.display = 'none';
        el.textContent = '';
    }
    if (wrapper) {
        wrapper.style.display = 'none';
    }
}

export function getCurrentDesign() {
    return { ...currentDesign };
}

function loadGoogleFont(fontName) {
    if (!fontName) return;
    const linkId = 'gfont-' + fontName.replace(/\s+/g, '-').toLowerCase();
    if (!document.getElementById(linkId)) {
        const link = document.createElement('link');
        link.id = linkId;
        link.rel = 'stylesheet';
        link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontName)}:wght@400;700&display=swap`;
        document.head.appendChild(link);

        if (document.fonts) {
            document.fonts.load(`1em "${fontName}"`).then(() => {
                // The glyphs just became available: redraw the artwork (no design change, nothing to save).
                if (kitRenderer) kitRenderer.invalidateArtwork();
            }).catch(err => {
                console.warn("Could not load custom font:", fontName, err);
            });
        }
    }
}

/** Pointer position in preview-canvas pixels (512 space), whatever the canvas' CSS size. */
function getMouseCoords(e, canvas) {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const x = ((clientX - rect.left) / rect.width) * 512;
    const y = ((clientY - rect.top) / rect.height) * 512;
    return { x, y };
}

/**
 * Lets the user drag decorations on a 2D canvas. Which elements exist, where they are and
 * how they move all come from kitLayout.js (DRAGGABLE_ELEMENTS), the same layout the
 * renderer draws with — so hit boxes always match what is on screen.
 * @param face 'front' | 'back'
 */
function bindDragEvents(canvas, face) {
    let drag = null; // { target, startX, startY }

    canvas.addEventListener('mousedown', onStart);
    canvas.addEventListener('touchstart', onStart, { passive: true });

    function onStart(e) {
        const p = getMouseCoords(e, canvas);
        const target = findDragTarget(getDragTargets(currentDesign, face), p.x, p.y);
        if (!target) return;
        drag = { target, startX: p.x, startY: p.y };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('touchmove', onMove, { passive: false });
        window.addEventListener('mouseup', onEnd);
        window.addEventListener('touchend', onEnd);
    }

    function onMove(e) {
        if (!drag) return;
        if (e.cancelable) e.preventDefault();
        const p = getMouseCoords(e, canvas);
        // Many moves per frame are coalesced by KitRenderer into a single 2D + 3D redraw.
        store.update(dragPatch(drag.target, p.x - drag.startX, p.y - drag.startY));
    }

    function onEnd() {
        if (!drag) return;
        drag = null;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('touchmove', onMove);
        window.removeEventListener('mouseup', onEnd);
        window.removeEventListener('touchend', onEnd);
    }

    canvas.addEventListener('mousemove', e => {
        if (drag) return;
        const p = getMouseCoords(e, canvas);
        const hovered = findDragTarget(getDragTargets(currentDesign, face), p.x, p.y);
        canvas.style.cursor = hovered ? 'move' : 'default';
    });
}
