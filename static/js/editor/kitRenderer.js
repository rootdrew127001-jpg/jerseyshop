/**
 * kitRenderer.js — turns the design into pixels for BOTH the 2D preview and the 3D viewer.
 *
 * Patterns used:
 *  - Observer:  KitRenderer subscribes to DesignStore and is the only thing that renders.
 *  - Strategy:  PIECE_VIEWS holds one rendering strategy per preview mode (full kit /
 *               jersey only / shorts only) instead of if/else ladders on `viewPiece`.
 *  - Facade:    Viewer3D hides the Three.js viewer module behind `render()` / `dressModel()`.
 *  - Dirty flag: changes are collected and drawn once per animation frame, so a drag or a
 *               slider firing 120 events/s costs at most one render per frame.
 *
 * 2D/3D parity: the four printable garment surfaces (jersey front/back, shorts front/back)
 * are drawn ONCE per change. The same canvases are uploaded as the 3D textures and
 * composited into the 2D preview, so the two views cannot show different artwork.
 *
 * This is the only module that imports textureBuilder.js. Keep it that way: an ES module
 * imported under two different URLs (e.g. with and without `?v=`) is loaded twice, and
 * each copy would own its own texture canvases.
 */
import {
    buildTexture, buildBackTexture, buildShortsTexture, buildShortsBackTexture,
    renderJersey2D, renderJersey2DSide, renderShorts2D, renderShorts2DSide,
    renderUniform2D, renderUniform2DSide
} from './textureBuilder.js?v=20261025_parity_fix';
import { applyShortsColorRule } from './designStore.js';
import { resolvePiece } from './kitLayout.js';

/** Design fields that never change the printed artwork (3D material/scene or commerce only). */
const NON_ARTWORK_KEYS = new Set(['finish', 'showroom', 'skinTone', 'fabricType', 'viewPiece']);
const NO_KEYS = new Set();
/** Pseudo-key: "repaint the artwork" when nothing in the design changed (fonts, images loaded). */
const ARTWORK_REFRESH = '@artwork';

/** Draws the four garment surfaces. Each is a THREE.CanvasTexture whose `.image` is its canvas. */
function buildSurfaces(design) {
    return {
        jerseyFront: buildTexture(design),
        jerseyBack: buildBackTexture(design),
        shortsFront: buildShortsTexture(design),
        shortsBack: buildShortsBackTexture(design)
    };
}

function faceArtwork(surfaces, isBack) {
    return {
        jersey: (isBack ? surfaces.jerseyBack : surfaces.jerseyFront).image,
        shorts: (isBack ? surfaces.shortsBack : surfaces.shortsFront).image
    };
}

/** Strategy table: how each preview mode draws a face (front/back) and the side view. */
export const PIECE_VIEWS = Object.freeze({
    full: {
        renderFace: (canvas, design, art, isBack) => renderUniform2D(canvas, design, isBack, art),
        renderSide: (canvas, design) => renderUniform2DSide(canvas, design, false)
    },
    jersey: {
        renderFace: (canvas, design, art, isBack) => renderJersey2D(canvas, design, isBack, art.jersey),
        renderSide: (canvas, design) => renderJersey2DSide(canvas, design, false)
    },
    shorts: {
        renderFace: (canvas, design, art, isBack) => renderShorts2D(canvas, design, isBack, art.shorts),
        renderSide: (canvas, design) => renderShorts2DSide(canvas, design, false)
    }
});

/** The three 2D preview canvases (front / back / side). */
export class Preview2D {
    #ids;

    constructor({ front, back, side }) {
        this.#ids = { front, back, side };
    }

    render(design, surfaces) {
        const view = PIECE_VIEWS[resolvePiece(design.viewPiece)];
        const front = document.getElementById(this.#ids.front);
        const back = document.getElementById(this.#ids.back);
        const side = document.getElementById(this.#ids.side);
        if (front) view.renderFace(front, design, faceArtwork(surfaces, false), false);
        if (back) view.renderFace(back, design, faceArtwork(surfaces, true), true);
        if (side) view.renderSide(side, design);
    }
}

/**
 * Facade over the Three.js viewer module. The viewer functions are injected (not imported)
 * so that editor.js stays the single importer of threeViewer.js — one scene, one module copy.
 */
export class Viewer3D {
    #api;

    constructor(api) {
        this.#api = api;
    }

    /** Loads a new GLB only when the requested fit/silhouette differs from the one requested last. */
    syncModel(design) {
        const gender = design.gender || 'male';
        const jerseyType = design.jerseyType || 'sleeveless';
        const active = this.#api.getActiveModel();
        if (active.gender !== gender || active.jerseyType !== jerseyType) {
            this.#api.loadJerseyModel(jerseyType, gender);
        }
    }

    /**
     * Applies a design change to the scene.
     * @param surfaces new garment surfaces, or null when the artwork did not change
     * @param dirty    Set of changed keys, or null for "everything"
     */
    render(design, surfaces, dirty) {
        const has = (key) => dirty === null || dirty.has(key);
        if (has('gender') || has('jerseyType')) this.syncModel(design);
        if (has('showroom')) this.#api.changeEnvironment(design.showroom || 'cyber');
        if (has('skinTone')) this.#api.setMannequinSkin(design.skinTone || 'black');
        if (surfaces) this.#applyArtwork(design, surfaces);
        if (has('finish')) this.#api.applyMaterialFinish(design.finish);
    }

    /** A freshly loaded model has default materials: dress it with the current kit. */
    dressModel(design, surfaces) {
        this.#applyArtwork(design, surfaces);
        this.#api.applyMaterialFinish(design.finish);
        this.#api.setMannequinSkin(design.skinTone || 'black');
    }

    #applyArtwork(design, surfaces) {
        const api = this.#api;
        api.setPartColor('jersey_body', design.baseColor);
        api.setPartColor('jersey_front', design.baseColor);
        api.setPartColor('jersey_back', design.baseColor);
        api.setTrimColor(design.accentColor, design.tertiaryColor || '#ffffff');
        api.applyTextureToPanel(surfaces.jerseyFront);
        api.applyTextureToBack(surfaces.jerseyBack);
        api.setPartColor('shorts', design.shortsBaseColor || design.baseColor);
        api.applyTextureToShortsFront(surfaces.shortsFront);
        api.applyTextureToShortsBack(surfaces.shortsBack);
    }
}

/** Observer of DesignStore that keeps the 2D preview and the 3D viewer in lock-step. */
export class KitRenderer {
    #preview;
    #viewer;
    #getDesign;
    #surfaces = null;
    #dirty = new Set();
    #everything = false;
    #frame = 0;
    #showingPreviewCopy = false;

    constructor({ preview, viewer, getDesign }) {
        this.#preview = preview;
        this.#viewer = viewer;
        this.#getDesign = getDesign;
    }

    /** DesignStore listener: remember what changed and draw on the next animation frame. */
    onDesignChange = (design, changedKeys) => {
        this.invalidate(changedKeys);
    };

    /** Marks keys dirty (`null` = everything) and schedules one render for the next frame. */
    invalidate(changedKeys = null) {
        if (changedKeys === null) this.#everything = true;
        else changedKeys.forEach(key => this.#dirty.add(key));
        if (!this.#frame) {
            this.#frame = requestAnimationFrame(() => {
                this.#frame = 0;
                this.flush();
            });
        }
    }

    /** Re-draws the artwork without a design change (e.g. a web font finished loading). */
    invalidateArtwork() {
        this.invalidate([ARTWORK_REFRESH]);
    }

    /**
     * Draws pending changes right now (e.g. before reading a canvas for a thumbnail).
     * If a preview copy is on screen, the live design is painted back.
     */
    flush() {
        this.#cancelFrame();
        if (!this.#everything && this.#dirty.size === 0 && !this.#showingPreviewCopy) return;
        const dirty = this.#everything ? null : new Set(this.#dirty);
        this.#everything = false;
        this.#dirty.clear();
        this.#draw(this.#getDesign(), dirty);
    }

    /** Renders the live design completely, right now (first paint, legacy direct mutations). */
    renderNow() {
        this.#everything = true;
        this.flush();
    }

    /**
     * Synchronously renders a design that is NOT the live state (e.g. a roster preview copy).
     * Only the artwork is shown; nothing is saved, and the next real change repaints the live design.
     */
    renderPreview(design) {
        this.flush(); // settle pending live changes first so they don't paint over the preview
        this.#draw(design, null, { preview: true });
    }

    /** Called when the viewer finished loading a GLB: re-dress it with the live design. */
    onModelReady() {
        const design = this.#getDesign();
        applyShortsColorRule(design);
        this.#surfaces = buildSurfaces(design);
        this.#viewer.dressModel(design, this.#surfaces);
    }

    #cancelFrame() {
        if (this.#frame) {
            cancelAnimationFrame(this.#frame);
            this.#frame = 0;
        }
    }

    #draw(design, dirty, { preview = false } = {}) {
        applyShortsColorRule(design);
        // If a preview copy is on screen, the live artwork must be repainted whatever changed.
        const replacingPreview = this.#showingPreviewCopy && !preview;
        this.#showingPreviewCopy = preview;
        const artworkChanged = preview || replacingPreview || dirty === null ||
            [...dirty].some(key => !NON_ARTWORK_KEYS.has(key));
        if (artworkChanged || !this.#surfaces) {
            this.#surfaces = buildSurfaces(design);
        }
        // Each view is isolated: a 2D drawing error must not freeze the 3D viewer, and vice versa.
        if (artworkChanged || dirty.has('viewPiece')) {
            try {
                this.#preview.render(design, this.#surfaces);
            } catch (err) {
                console.error('[KitRenderer] 2D preview render failed:', err);
            }
        }
        try {
            this.#viewer.render(design, artworkChanged ? this.#surfaces : null, preview ? NO_KEYS : dirty);
        } catch (err) {
            console.error('[KitRenderer] 3D viewer render failed:', err);
        }
    }
}
