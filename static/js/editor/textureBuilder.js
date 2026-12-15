import * as THREE from 'three';
import { SURFACE_SIZE, UNIFORM_LAYOUT, BACK_NAME_ARC_RADIUS } from './kitLayout.js';

/**
 * The canvas' 2D context reset to its default state, exactly as if the canvas were new.
 * Some pattern branches leave state behind (e.g. lineJoin/lineCap = 'round'); without a
 * reset, a reused canvas draws later outlines differently from a fresh one — which made
 * the reused 3D texture canvases subtly disagree with the 2D preview.
 */
function freshContext(canvas) {
    const ctx = canvas.getContext('2d');
    if (typeof ctx.reset === 'function') {
        ctx.reset();
    } else {
        canvas.width = canvas.width; // resets all context state on browsers without ctx.reset()
    }
    return ctx;
}

const scratchCanvases = new Map();

/**
 * A reusable offscreen canvas per purpose, in a fresh state, so the 2D preview allocates
 * nothing per frame (it used to create ~13 canvases on every keystroke/drag).
 */
function getScratchCanvas(purpose) {
    let canvas = scratchCanvases.get(purpose);
    if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = SURFACE_SIZE;
        canvas.height = SURFACE_SIZE;
        scratchCanvases.set(purpose, canvas);
    }
    freshContext(canvas);
    return canvas;
}

let cachedFrontCanvas = null;
let cachedFrontTexture = null;

export function buildTexture(options = {}) {
    if (!cachedFrontCanvas) {
        cachedFrontCanvas = document.createElement('canvas');
        cachedFrontCanvas.width = 512;
        cachedFrontCanvas.height = 512;
    }
    const ctx = freshContext(cachedFrontCanvas);
    drawRawDesign(ctx, options, false, false);
    if (!cachedFrontTexture) {
        cachedFrontTexture = new THREE.CanvasTexture(cachedFrontCanvas);
    }
    if (THREE.SRGBColorSpace) {
        cachedFrontTexture.colorSpace = THREE.SRGBColorSpace;
    }
    cachedFrontTexture.needsUpdate = true;
    return cachedFrontTexture;
}

let cachedBackCanvas = null;
let cachedBackTexture = null;

export function buildBackTexture(options = {}) {
    if (!cachedBackCanvas) {
        cachedBackCanvas = document.createElement('canvas');
        cachedBackCanvas.width = 512;
        cachedBackCanvas.height = 512;
    }
    const ctx = freshContext(cachedBackCanvas);
    drawRawDesign(ctx, options, true, false);
    if (!cachedBackTexture) {
        cachedBackTexture = new THREE.CanvasTexture(cachedBackCanvas);
    }
    if (THREE.SRGBColorSpace) {
        cachedBackTexture.colorSpace = THREE.SRGBColorSpace;
    }
    cachedBackTexture.needsUpdate = true;
    return cachedBackTexture;
}

let cachedShortsFrontCanvas = null;
let cachedShortsFrontTexture = null;

export function buildShortsTexture(options = {}) {
    if (!cachedShortsFrontCanvas) {
        cachedShortsFrontCanvas = document.createElement('canvas');
        cachedShortsFrontCanvas.width = 512;
        cachedShortsFrontCanvas.height = 512;
    }
    const ctx = freshContext(cachedShortsFrontCanvas);
    drawRawShortsDesign(ctx, options, false);
    if (!cachedShortsFrontTexture) {
        cachedShortsFrontTexture = new THREE.CanvasTexture(cachedShortsFrontCanvas);
    }
    if (THREE.SRGBColorSpace) {
        cachedShortsFrontTexture.colorSpace = THREE.SRGBColorSpace;
    }
    cachedShortsFrontTexture.needsUpdate = true;
    return cachedShortsFrontTexture;
}

let cachedShortsBackCanvas = null;
let cachedShortsBackTexture = null;

export function buildShortsBackTexture(options = {}) {
    if (!cachedShortsBackCanvas) {
        cachedShortsBackCanvas = document.createElement('canvas');
        cachedShortsBackCanvas.width = 512;
        cachedShortsBackCanvas.height = 512;
    }
    const ctx = freshContext(cachedShortsBackCanvas);
    drawRawShortsDesign(ctx, options, true);
    if (!cachedShortsBackTexture) {
        cachedShortsBackTexture = new THREE.CanvasTexture(cachedShortsBackCanvas);
    }
    if (THREE.SRGBColorSpace) {
        cachedShortsBackTexture.colorSpace = THREE.SRGBColorSpace;
    }
    cachedShortsBackTexture.needsUpdate = true;
    return cachedShortsBackTexture;
}

export function drawRawShortsDesign(ctx, options, isBack = false) {
    const matchJersey = options.matchJerseyColors !== false;
    const baseColor = matchJersey ? (options.baseColor || '#4F46E5') : (options.shortsBaseColor || options.baseColor || '#4F46E5');
    const accentColor = matchJersey ? (options.accentColor || '#7C3AED') : (options.shortsAccentColor || options.accentColor || '#7C3AED');
    const tertiaryColor = options.tertiaryColor || '#ffffff';
    const pattern = options.pattern || 'none';
    const logo = options.logo || 'none';
    const number = options.number || '23';
    const font = options.font || 'athletic';
    const customFont = options.customFont || '';
    const outlineWeight = options.outlineWeight !== undefined ? options.outlineWeight : 8;
    const showShortsLogo = options.showShortsLogo !== undefined ? options.showShortsLogo : true;
    const showShortsNumber = options.showShortsNumber !== undefined ? options.showShortsNumber : true;
    const customLogoImage = options.customLogoImage || null;

    // Shorts front draggable coordinates & sizes
    const shortsNumberX = options.shortsNumberX !== undefined ? options.shortsNumberX : 127;
    const shortsNumberY = options.shortsNumberY !== undefined ? options.shortsNumberY : 385;
    const shortsNumberSize = options.shortsNumberSize !== undefined ? options.shortsNumberSize : 54;

    const shortsLogoX = options.shortsLogoX !== undefined ? options.shortsLogoX : 385;
    const shortsLogoY = options.shortsLogoY !== undefined ? options.shortsLogoY : 385;
    const shortsLogoSize = options.shortsLogoSize !== undefined ? options.shortsLogoSize : 46;

    const showShortsText = options.showShortsText !== undefined ? options.showShortsText : false;
    const shortsText = options.shortsText || '';
    const shortsTextX = options.shortsTextX !== undefined ? options.shortsTextX : 385;
    const shortsTextY = options.shortsTextY !== undefined ? options.shortsTextY : 320;
    const shortsTextSize = options.shortsTextSize !== undefined ? options.shortsTextSize : 32;

    // Shorts back draggable coordinates & sizes
    const showShortsBackNumber = options.showShortsBackNumber !== undefined ? options.showShortsBackNumber : false;
    const shortsBackNumberX = options.shortsBackNumberX !== undefined ? options.shortsBackNumberX : 385;
    const shortsBackNumberY = options.shortsBackNumberY !== undefined ? options.shortsBackNumberY : 385;
    const shortsBackNumberSize = options.shortsBackNumberSize !== undefined ? options.shortsBackNumberSize : 54;

    const showShortsBackText = options.showShortsBackText !== undefined ? options.showShortsBackText : false;
    const shortsBackText = options.shortsBackText || '';
    const shortsBackTextX = options.shortsBackTextX !== undefined ? options.shortsBackTextX : 256;
    const shortsBackTextY = options.shortsBackTextY !== undefined ? options.shortsBackTextY : 385;
    const shortsBackTextSize = options.shortsBackTextSize !== undefined ? options.shortsBackTextSize : 32;

    // 1. Base shorts background
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 512, 512);

    // 2. Coordinated pattern matching jersey
    if (pattern === 'panel') {
        // Lateral outer side panels calibrated to outer leg contour (X: 0..146 and 366..512)
        ctx.fillStyle = accentColor;
        ctx.fillRect(0, 0, 146, 512);
        ctx.fillRect(366, 0, 146, 512);
        ctx.fillStyle = tertiaryColor;
        ctx.fillRect(146, 0, 12, 512);
        ctx.fillRect(354, 0, 12, 512);
    } else {
        drawPattern(ctx, pattern, baseColor, accentColor, tertiaryColor);
    }

    // 3. Elastic Waistband at top (Y = 0..108, matching 2D waist contour & 3D top rim)
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 0, 512, 108);

    ctx.fillStyle = tertiaryColor;
    ctx.fillRect(0, 96, 512, 8);

    // Fine elastic waistband ribbing
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let x = 0; x < 512; x += 8) {
        ctx.fillRect(x, 0, 1.5, 108);
    }

    // Waistband bottom seam shadow
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, 108);
    ctx.lineTo(512, 108);
    ctx.stroke();

    // 4. Leg Bottom Opening Hem Trim (Y = 436..512, matching 2D hem contour & 3D bottom rim)
    // Left leg opening (X: 0..248)
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 442, 248, 70);
    ctx.fillStyle = tertiaryColor;
    ctx.fillRect(0, 436, 248, 6);

    // Right leg opening (X: 264..512)
    ctx.fillStyle = accentColor;
    ctx.fillRect(264, 442, 248, 70);
    ctx.fillStyle = tertiaryColor;
    ctx.fillRect(264, 436, 248, 6);

    // 5. Front-only leg details (Logo, Player Number, Custom Shorts Wordmark)
    if (!isBack) {
        // Team Crest Badge on leg
        if (showShortsLogo && logo !== 'none') {
            drawLogo(ctx, logo, shortsLogoX, shortsLogoY, shortsLogoSize, tertiaryColor, accentColor, customLogoImage);
        }

        // Shorts Custom Text / Wordmark
        if (showShortsText && shortsText) {
            ctx.save();
            ctx.fillStyle = tertiaryColor || '#ffffff';
            ctx.strokeStyle = baseColor || '#000000';
            ctx.lineWidth = Math.max(1, Math.round(outlineWeight * 0.35));
            ctx.font = getFontString('shorts_text', font, customFont, shortsTextSize);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
            ctx.shadowBlur = 4;
            ctx.strokeText(shortsText, shortsTextX, shortsTextY);
            ctx.shadowBlur = 0;
            ctx.fillText(shortsText, shortsTextX, shortsTextY);
            ctx.restore();
        }

        // Player Number on leg
        if (showShortsNumber && number) {
            ctx.save();
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = tertiaryColor;
            ctx.lineWidth = Math.max(1, Math.round(outlineWeight * 0.5));
            ctx.font = getFontString('number', font, customFont, shortsNumberSize);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
            ctx.shadowBlur = 6;
            ctx.strokeText(number, shortsNumberX, shortsNumberY);
            ctx.shadowBlur = 0;
            ctx.fillText(number, shortsNumberX, shortsNumberY);
            ctx.restore();
        }
    } else {
        // Back leg details (if enabled)
        if (showShortsBackNumber && number) {
            ctx.save();
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = tertiaryColor;
            ctx.lineWidth = Math.max(1, Math.round(outlineWeight * 0.5));
            ctx.font = getFontString('number', font, customFont, shortsBackNumberSize);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
            ctx.shadowBlur = 6;
            ctx.strokeText(number, shortsBackNumberX, shortsBackNumberY);
            ctx.shadowBlur = 0;
            ctx.fillText(number, shortsBackNumberX, shortsBackNumberY);
            ctx.restore();
        }

        if (showShortsBackText && shortsBackText) {
            ctx.save();
            ctx.fillStyle = tertiaryColor || '#ffffff';
            ctx.strokeStyle = baseColor || '#000000';
            ctx.lineWidth = Math.max(1, Math.round(outlineWeight * 0.35));
            ctx.font = getFontString('shorts_text', font, customFont, shortsBackTextSize);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
            ctx.shadowBlur = 4;
            ctx.strokeText(shortsBackText, shortsBackTextX, shortsBackTextY);
            ctx.shadowBlur = 0;
            ctx.fillText(shortsBackText, shortsBackTextX, shortsBackTextY);
            ctx.restore();
        }
    }
}


export function drawRawDesign(ctx, options, isBack = false, mirrorBack = false) {
    const isFemale = options && options.gender === 'female';
    if (!isBack) {
        const defaultFrontNumSize = isFemale ? 124 : 140;
        const defaultTeamY = isFemale ? 98 : 96;
        const defaultNumberY = isFemale ? 336 : 340;
        const defaultLogoY = isFemale ? 158 : 155;
        const defaultSponsorY = isFemale ? 222 : 222;

        const {
            number = '23',
            baseColor = '#4F46E5',
            accentColor = '#7C3AED',
            tertiaryColor = '#ffffff',
            pattern = 'none',
            logo = 'none',
            font = 'athletic',
            sponsorText = '',
            frontNumberSize = options.frontNumberSize !== undefined ? options.frontNumberSize : (options.numberSize !== undefined ? options.numberSize : defaultFrontNumSize),
            outlineWeight = 8,
            customFont = '',
            logoX = 256,
            logoY = options.logoY !== undefined ? options.logoY : defaultLogoY,
            sponsorX = 256,
            sponsorY = options.sponsorY !== undefined ? options.sponsorY : defaultSponsorY,
            numberX = 256,
            numberY = options.numberY !== undefined ? options.numberY : defaultNumberY,
            teamX = 256,
            teamY = options.teamY !== undefined ? options.teamY : defaultTeamY,
            logoSize = isFemale ? 54 : 60,
            customLogoImage = null,
            frontText = options.frontText !== undefined ? options.frontText : (options.teamName || 'TEAM'),
            showFrontText = options.showFrontText !== undefined ? options.showFrontText : true,
            showFrontNumber = options.showFrontNumber !== undefined ? options.showFrontNumber : true,
            showSponsor = options.showSponsor !== undefined ? options.showSponsor : !!options.sponsorText
        } = options;

        ctx.fillStyle = baseColor;
        ctx.fillRect(0, 0, 512, 512);

        drawPattern(ctx, pattern, baseColor, accentColor, tertiaryColor);

        if (logo !== 'none') {
            drawLogo(ctx, logo, logoX, logoY, logoSize, tertiaryColor, accentColor, customLogoImage);
        }

        if (showSponsor && sponsorText) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = tertiaryColor;
            ctx.lineWidth = Math.max(1, Math.round(outlineWeight * 0.5));
            ctx.font = getFontString('sponsor', font, customFont);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeText(sponsorText.toUpperCase(), sponsorX, sponsorY);
            ctx.fillText(sponsorText.toUpperCase(), sponsorX, sponsorY);
        }

        if (showFrontNumber && number) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = tertiaryColor;
            ctx.lineWidth = outlineWeight;
            ctx.font = getFontString('number', font, customFont, frontNumberSize);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.shadowColor = 'rgba(0,0,0,0.4)';
            ctx.shadowBlur = 10;
            ctx.strokeText(number, numberX, numberY);
            ctx.shadowBlur = 0;
            ctx.fillText(number, numberX, numberY);
        }

        if (showFrontText && frontText) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = tertiaryColor;
            ctx.lineWidth = Math.max(1, Math.round(outlineWeight * 0.5));
            ctx.font = getFontString('team', font, customFont);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeText(frontText.toUpperCase(), teamX, teamY);
            ctx.fillText(frontText.toUpperCase(), teamX, teamY);
        }
    } else {
        const defaultBackNumSize = isFemale ? 124 : 140;
        const defaultBackNumberY = isFemale ? 285 : 290;
        const defaultBackNameY = isFemale ? 375 : 380;

        const {
            number = '23',
            baseColor = '#4F46E5',
            accentColor = '#7C3AED',
            tertiaryColor = '#ffffff',
            pattern = 'none',
            font = 'athletic',
            backNumberSize = options.backNumberSize !== undefined ? options.backNumberSize : (options.numberSize !== undefined ? options.numberSize : defaultBackNumSize),
            outlineWeight = 8,
            customFont = '',
            backNameX = 256,
            backNameY = options.backNameY !== undefined ? options.backNameY : defaultBackNameY,
            backNumberX = 256,
            backNumberY = options.backNumberY !== undefined ? options.backNumberY : defaultBackNumberY,
            backName = options.backName !== undefined ? options.backName : (options.teamName || 'PLAYER'),
            showBackText = options.showBackText !== undefined ? options.showBackText : true,
            showBackNumber = options.showBackNumber !== undefined ? options.showBackNumber : true
        } = options;

        ctx.fillStyle = baseColor;
        ctx.fillRect(0, 0, 512, 512);

        drawPattern(ctx, pattern, baseColor, accentColor, tertiaryColor);

        if (mirrorBack) {
            ctx.save();
            ctx.translate(512, 0);
            ctx.scale(-1, 1);
        }

        if (showBackText && backName) {
            const nameFont = getFontString('name', font, customFont);
            drawArchedText(ctx, backName.toUpperCase(), backNameX, backNameY, BACK_NAME_ARC_RADIUS, Math.PI * 1.5, nameFont, '#ffffff', tertiaryColor);
        }

        if (showBackNumber && number) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = tertiaryColor;
            ctx.lineWidth = outlineWeight + 2;
            ctx.font = getFontString('number_back', font, customFont, backNumberSize);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.shadowColor = 'rgba(0,0,0,0.4)';
            ctx.shadowBlur = 12;
            ctx.strokeText(number, backNumberX, backNumberY);
            ctx.shadowBlur = 0;
            ctx.fillText(number, backNumberX, backNumberY);
        }

        if (mirrorBack) {
            ctx.restore();
        }
    }
}

export function pathJersey(ctx, isBack = false) {
    ctx.beginPath();
    if (isBack) {
        // Back neckline is higher
        ctx.moveTo(256, 52);
        ctx.quadraticCurveTo(205, 52, 172, 44);
    } else {
        // Front neckline has athletic scoop
        ctx.moveTo(256, 82);
        ctx.quadraticCurveTo(208, 80, 172, 44);
    }
    // Left shoulder strap
    ctx.lineTo(122, 60);
    // Left armhole athletic scoop to armpit
    ctx.bezierCurveTo(145, 115, 120, 160, 66, 185);
    // Left side seam running down to hem (captures side panel 66..110)
    ctx.lineTo(76, 468);
    // Bottom hem gently curved
    ctx.quadraticCurveTo(256, 482, 436, 468);
    // Right side seam running up to armpit (captures side panel 402..446)
    ctx.lineTo(446, 185);
    // Right armhole athletic scoop to shoulder
    ctx.bezierCurveTo(392, 160, 367, 115, 390, 60);
    // Right shoulder strap
    ctx.lineTo(340, 44);
    // Return to neck center
    if (isBack) {
        ctx.quadraticCurveTo(307, 52, 256, 52);
    } else {
        ctx.quadraticCurveTo(304, 80, 256, 82);
    }
    ctx.closePath();
}

export function pathTshirt(ctx, isBack = false) {
    ctx.beginPath();
    if (isBack) {
        // Back neckline is higher
        ctx.moveTo(256, 38);
        ctx.quadraticCurveTo(210, 38, 185, 34);
    } else {
        // Front round crewneck
        ctx.moveTo(256, 75);
        ctx.quadraticCurveTo(210, 72, 185, 34);
    }
    // Left shoulder slope out to sleeve crown
    ctx.lineTo(112, 30);
    // Outer sleeve top down to cuff edge
    ctx.lineTo(15, 90);
    // Left sleeve cuff
    ctx.lineTo(31, 185);
    // Left underarm seam in to armpit hollow
    ctx.bezierCurveTo(70, 195, 100, 205, 123, 210);
    // Left torso side down to bottom hem
    ctx.bezierCurveTo(128, 280, 136, 380, 145, 486);
    // Bottom hem curve
    ctx.quadraticCurveTo(256, 494, 367, 486);
    // Right torso side up to armpit hollow
    ctx.bezierCurveTo(376, 380, 384, 280, 389, 210);
    // Right underarm seam out to cuff
    ctx.bezierCurveTo(412, 205, 442, 195, 481, 185);
    // Right sleeve cuff
    ctx.lineTo(497, 90);
    // Outer sleeve top up to shoulder crown
    ctx.lineTo(400, 30);
    // Right shoulder slope to collar
    ctx.lineTo(327, 34);
    // Collar return to center
    if (isBack) {
        ctx.quadraticCurveTo(302, 38, 256, 38);
    } else {
        ctx.quadraticCurveTo(302, 72, 256, 75);
    }
    ctx.closePath();
}

export function pathFemaleJersey(ctx, isBack = false) {
    ctx.beginPath();
    if (isBack) {
        // Back neckline is higher
        ctx.moveTo(256, 54);
        ctx.quadraticCurveTo(208, 54, 180, 48);
    } else {
        // Front neckline has feminine athletic scoop
        ctx.moveTo(256, 86);
        ctx.quadraticCurveTo(208, 84, 180, 48);
    }
    // Left shoulder strap (tailored athletic cut)
    ctx.lineTo(134, 62);
    // Left armhole athletic scoop to armpit
    ctx.bezierCurveTo(150, 115, 130, 165, 84, 192);
    // Left contoured waist running down to hem (inward curve at waist, flare at hips)
    ctx.bezierCurveTo(90, 260, 106, 310, 106, 350);
    ctx.bezierCurveTo(106, 390, 98, 435, 94, 468);
    // Bottom hem gently curved athletic drop hem
    ctx.quadraticCurveTo(256, 482, 418, 468);
    // Right contoured waist running up to armpit
    ctx.bezierCurveTo(414, 435, 406, 390, 406, 350);
    ctx.bezierCurveTo(406, 310, 422, 260, 428, 192);
    // Right armhole athletic scoop to shoulder
    ctx.bezierCurveTo(382, 165, 362, 115, 378, 62);
    // Right shoulder strap
    ctx.lineTo(332, 48);
    // Return to neck center
    if (isBack) {
        ctx.quadraticCurveTo(304, 54, 256, 54);
    } else {
        ctx.quadraticCurveTo(304, 84, 256, 86);
    }
    ctx.closePath();
}

export function pathFemaleTshirt(ctx, isBack = false) {
    ctx.beginPath();
    if (isBack) {
        // Back neckline
        ctx.moveTo(256, 40);
        ctx.quadraticCurveTo(210, 40, 185, 36);
    } else {
        // Front scoop crewneck
        ctx.moveTo(256, 80);
        ctx.quadraticCurveTo(210, 76, 185, 36);
    }
    // Left shoulder slope
    ctx.lineTo(120, 34);
    // Left cap sleeve outer crown
    ctx.lineTo(34, 96);
    // Left sleeve cuff
    ctx.lineTo(48, 180);
    // Left underarm seam to armpit hollow
    ctx.bezierCurveTo(80, 190, 106, 200, 128, 206);
    // Left contoured torso down to hem
    ctx.bezierCurveTo(134, 275, 146, 340, 146, 365);
    ctx.bezierCurveTo(146, 395, 140, 445, 138, 486);
    // Bottom hem curve
    ctx.quadraticCurveTo(256, 494, 374, 486);
    // Right contoured torso up to armpit
    ctx.bezierCurveTo(372, 445, 366, 395, 366, 365);
    ctx.bezierCurveTo(366, 340, 378, 275, 384, 206);
    // Right underarm seam out to cuff
    ctx.bezierCurveTo(406, 200, 432, 190, 464, 180);
    // Right sleeve cuff
    ctx.lineTo(478, 96);
    // Outer sleeve top up to shoulder crown
    ctx.lineTo(392, 34);
    // Right shoulder slope to collar
    ctx.lineTo(327, 36);
    // Collar return to center
    if (isBack) {
        ctx.quadraticCurveTo(302, 40, 256, 40);
    } else {
        ctx.quadraticCurveTo(302, 76, 256, 80);
    }
    ctx.closePath();
}

/**
 * @param artwork optional pre-drawn jersey surface (the 3D texture canvas). When given it is
 *                reused as-is, which guarantees the 2D preview shows exactly the 3D artwork.
 */
export function renderJersey2D(targetCanvas, options, isBack = false, artwork = null) {
    if (!targetCanvas) {
        console.error("targetCanvas is null in renderJersey2D");
        return;
    }
    const ctx = targetCanvas.getContext('2d');
    const width = targetCanvas.width;
    const height = targetCanvas.height;

    ctx.clearRect(0, 0, width, height);

    const isTshirt = options && options.jerseyType === 'tshirt';
    const isFemale = options && options.gender === 'female';

    let designCanvas = artwork;
    if (!designCanvas) {
        designCanvas = getScratchCanvas('jerseyArtwork');
        drawRawDesign(designCanvas.getContext('2d'), options, isBack);
    }

    ctx.save();
    const scaleFactor = width / 512;
    const offsetX = (width - 512 * scaleFactor) / 2;
    const offsetY = (height - 512 * scaleFactor) / 2;
    ctx.translate(offsetX, offsetY);
    ctx.scale(scaleFactor, scaleFactor);

    if (isTshirt) {
        if (isFemale) {
            pathFemaleTshirt(ctx, isBack);
        } else {
            pathTshirt(ctx, isBack);
        }
    } else {
        if (isFemale) {
            pathFemaleJersey(ctx, isBack);
        } else {
            pathJersey(ctx, isBack);
        }
    }
    ctx.clip();

    ctx.drawImage(designCanvas, 0, 0, 512, 512);

    ctx.globalCompositeOperation = 'multiply';

    // Soft lateral cylindrical lighting across torso
    const sideGrad = ctx.createLinearGradient(0, 0, 512, 0);
    sideGrad.addColorStop(0, 'rgba(0, 0, 0, 0.30)');
    sideGrad.addColorStop(0.18, 'rgba(0, 0, 0, 0.05)');
    sideGrad.addColorStop(0.35, 'rgba(0, 0, 0, 0)');
    sideGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0)');
    sideGrad.addColorStop(0.82, 'rgba(0, 0, 0, 0.05)');
    sideGrad.addColorStop(1, 'rgba(0, 0, 0, 0.30)');
    ctx.fillStyle = sideGrad;
    ctx.fillRect(0, 0, 512, 512);

    if (isTshirt) {
        // Armpit hollow shadows for T-shirt
        const leftArmX = isFemale ? 128 : 123;
        const rightArmX = isFemale ? 384 : 389;
        const armY = isFemale ? 206 : 210;

        const rightArmpitGrad = ctx.createRadialGradient(rightArmX, armY, 0, rightArmX, armY, 65);
        rightArmpitGrad.addColorStop(0, 'rgba(0,0,0,0.38)');
        rightArmpitGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rightArmpitGrad;
        ctx.fillRect(0, 0, 512, 512);

        const leftArmpitGrad = ctx.createRadialGradient(leftArmX, armY, 0, leftArmX, armY, 65);
        leftArmpitGrad.addColorStop(0, 'rgba(0,0,0,0.38)');
        leftArmpitGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = leftArmpitGrad;
        ctx.fillRect(0, 0, 512, 512);

        // Collar / chest depth gradient
        const neckY = isBack ? (isFemale ? 40 : 38) : (isFemale ? 80 : 75);
        const neckShadowGrad = ctx.createRadialGradient(256, neckY, 0, 256, neckY, 110);
        neckShadowGrad.addColorStop(0, 'rgba(0,0,0,0.25)');
        neckShadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = neckShadowGrad;
        ctx.fillRect(0, 0, 512, 512);

        // Realistic fabric folds across sleeves and torso
        if (isFemale) {
            drawEmbossedFold(ctx, 45, 140, 85, 120, 120, 145, 0.20, 0.10);
            drawEmbossedFold(ctx, 467, 140, 427, 120, 392, 145, 0.20, 0.10);
            drawEmbossedFold(ctx, 146, 330, 202, 315, 260, 345, 0.18, 0.08);
            drawEmbossedFold(ctx, 366, 360, 310, 350, 252, 375, 0.18, 0.08);
            drawEmbossedFold(ctx, 140, 415, 205, 400, 275, 430, 0.16, 0.07);
            drawEmbossedFold(ctx, 372, 435, 305, 425, 235, 450, 0.16, 0.07);
        } else {
            drawEmbossedFold(ctx, 35, 140, 75, 120, 115, 145, 0.22, 0.10);
            drawEmbossedFold(ctx, 477, 140, 437, 120, 397, 145, 0.22, 0.10);
            drawEmbossedFold(ctx, 140, 320, 200, 305, 260, 335, 0.18, 0.08);
            drawEmbossedFold(ctx, 372, 350, 310, 340, 250, 365, 0.18, 0.08);
            drawEmbossedFold(ctx, 142, 410, 205, 395, 275, 425, 0.16, 0.07);
            drawEmbossedFold(ctx, 370, 430, 305, 420, 235, 445, 0.16, 0.07);
        }
    } else {
        // Armpit hollow shadows for sleeveless
        const leftArmX = isFemale ? 84 : 66;
        const rightArmX = isFemale ? 428 : 446;
        const armY = isFemale ? 192 : 185;

        const rightArmpitGrad = ctx.createRadialGradient(rightArmX, armY, 0, rightArmX, armY, 75);
        rightArmpitGrad.addColorStop(0, 'rgba(0,0,0,0.38)');
        rightArmpitGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rightArmpitGrad;
        ctx.fillRect(0, 0, 512, 512);

        const leftArmpitGrad = ctx.createRadialGradient(leftArmX, armY, 0, leftArmX, armY, 75);
        leftArmpitGrad.addColorStop(0, 'rgba(0,0,0,0.38)');
        leftArmpitGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = leftArmpitGrad;
        ctx.fillRect(0, 0, 512, 512);

        // Collar / chest depth gradient
        const neckY = isBack ? (isFemale ? 54 : 52) : (isFemale ? 86 : 82);
        const neckShadowGrad = ctx.createRadialGradient(256, neckY, 0, 256, neckY, 120);
        neckShadowGrad.addColorStop(0, 'rgba(0,0,0,0.25)');
        neckShadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = neckShadowGrad;
        ctx.fillRect(0, 0, 512, 512);

        // Folds for sleeveless
        if (isFemale) {
            drawEmbossedFold(ctx, 106, 335, 185, 320, 260, 345, 0.18, 0.08);
            drawEmbossedFold(ctx, 406, 360, 325, 350, 252, 375, 0.18, 0.08);
            drawEmbossedFold(ctx, 100, 415, 195, 400, 280, 430, 0.16, 0.07);
            drawEmbossedFold(ctx, 412, 435, 315, 425, 230, 450, 0.16, 0.07);
            drawEmbossedFold(ctx, 102, 215, 185, 225, 245, 200, 0.16, 0.09);
            drawEmbossedFold(ctx, 410, 215, 327, 225, 267, 200, 0.16, 0.09);
        } else {
            drawEmbossedFold(ctx, 80, 320, 180, 305, 260, 335, 0.20, 0.10);
            drawEmbossedFold(ctx, 432, 350, 330, 340, 250, 365, 0.20, 0.10);
            drawEmbossedFold(ctx, 80, 410, 190, 395, 280, 425, 0.18, 0.08);
            drawEmbossedFold(ctx, 432, 430, 320, 420, 225, 445, 0.18, 0.08);
            drawEmbossedFold(ctx, 90, 210, 180, 225, 245, 195, 0.18, 0.10);
            drawEmbossedFold(ctx, 422, 210, 332, 225, 267, 195, 0.18, 0.10);
        }
    }

    ctx.globalCompositeOperation = 'screen';
    const highlightGrad = ctx.createLinearGradient(120, 0, 392, 0);
    highlightGrad.addColorStop(0, 'rgba(255,255,255,0)');
    highlightGrad.addColorStop(0.35, 'rgba(255,255,255,0.06)');
    highlightGrad.addColorStop(0.5, 'rgba(255,255,255,0.09)');
    highlightGrad.addColorStop(0.65, 'rgba(255,255,255,0.06)');
    highlightGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = highlightGrad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.restore();

    // Seams and stitches
    ctx.save();
    const scaleFactor2 = width / 512;
    ctx.scale(scaleFactor2, scaleFactor2);

    function drawNeedleStitches(x1, y1, x2, y2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
    }

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.lineWidth = 1.6;

    if (isTshirt) {
        if (isFemale) {
            // Left contoured torso seam
            ctx.beginPath();
            ctx.moveTo(128, 206);
            ctx.bezierCurveTo(134, 275, 146, 340, 146, 365);
            ctx.bezierCurveTo(146, 395, 140, 445, 138, 486);
            ctx.stroke();

            // Right contoured torso seam
            ctx.beginPath();
            ctx.moveTo(384, 206);
            ctx.bezierCurveTo(378, 275, 366, 340, 366, 365);
            ctx.bezierCurveTo(366, 395, 372, 445, 374, 486);
            ctx.stroke();

            // Underarm seams
            ctx.beginPath();
            ctx.moveTo(48, 180);
            ctx.quadraticCurveTo(90, 195, 128, 206);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(464, 180);
            ctx.quadraticCurveTo(422, 195, 384, 206);
            ctx.stroke();

            // Stitches
            drawNeedleStitches(36, 100, 49, 175);
            drawNeedleStitches(476, 100, 463, 175);
            drawNeedleStitches(120, 34, 185, 36);
            drawNeedleStitches(392, 34, 327, 36);

            // Hem stitches
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([2, 4]);
            ctx.beginPath();
            ctx.moveTo(140, 474);
            ctx.quadraticCurveTo(256, 482, 372, 474);
            ctx.stroke();
            ctx.restore();

            // Crewneck collar
            if (!isBack) {
                ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
                ctx.beginPath();
                ctx.moveTo(185, 36);
                ctx.quadraticCurveTo(256, 56, 327, 36);
                ctx.quadraticCurveTo(256, 28, 185, 36);
                ctx.closePath();
                ctx.fill();

                ctx.save();
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)';
                ctx.lineWidth = 1.5;
                for (let x = 192; x <= 320; x += 6) {
                    let dx = (x - 256) / 70;
                    let yFront = 80 - 38 * (1 - dx * dx);
                    ctx.beginPath();
                    ctx.moveTo(x, yFront - 4);
                    ctx.lineTo(x, yFront + 2);
                    ctx.stroke();
                }
                ctx.restore();

                ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.lineWidth = 3.8;
                ctx.beginPath();
                ctx.moveTo(185, 36);
                ctx.quadraticCurveTo(210, 76, 256, 80);
                ctx.quadraticCurveTo(302, 76, 327, 36);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(185, 36);
                ctx.quadraticCurveTo(210, 76, 256, 80);
                ctx.quadraticCurveTo(302, 76, 327, 36);
                ctx.stroke();
            } else {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.lineWidth = 3.8;
                ctx.beginPath();
                ctx.moveTo(185, 36);
                ctx.quadraticCurveTo(210, 40, 256, 40);
                ctx.quadraticCurveTo(302, 40, 327, 36);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(185, 36);
                ctx.quadraticCurveTo(210, 40, 256, 40);
                ctx.quadraticCurveTo(302, 40, 327, 36);
                ctx.stroke();
            }
        } else {
            // Left torso side seam
            ctx.beginPath();
            ctx.moveTo(123, 210);
            ctx.lineTo(145, 486);
            ctx.stroke();

            // Right torso side seam
            ctx.beginPath();
            ctx.moveTo(389, 210);
            ctx.lineTo(367, 486);
            ctx.stroke();

            // Underarm seams
            ctx.beginPath();
            ctx.moveTo(31, 185);
            ctx.quadraticCurveTo(80, 200, 123, 210);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(481, 185);
            ctx.quadraticCurveTo(432, 200, 389, 210);
            ctx.stroke();

            // Sleeve cuff stitches
            drawNeedleStitches(19, 95, 33, 180);
            drawNeedleStitches(493, 95, 479, 180);

            // Shoulder stitches
            drawNeedleStitches(112, 30, 185, 34);
            drawNeedleStitches(400, 30, 327, 34);

            // Bottom hem stitches
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([2, 4]);
            ctx.beginPath();
            ctx.moveTo(147, 474);
            ctx.quadraticCurveTo(256, 482, 365, 474);
            ctx.stroke();
            ctx.restore();

            // Crewneck collar ribbing & interior
            if (!isBack) {
                ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
                ctx.beginPath();
                ctx.moveTo(185, 34);
                ctx.quadraticCurveTo(256, 54, 327, 34);
                ctx.quadraticCurveTo(256, 26, 185, 34);
                ctx.closePath();
                ctx.fill();

                // Ribbing vertical hash lines
                ctx.save();
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)';
                ctx.lineWidth = 1.5;
                for (let x = 192; x <= 320; x += 6) {
                    let dx = (x - 256) / 70;
                    let yFront = 75 - 38 * (1 - dx * dx);
                    ctx.beginPath();
                    ctx.moveTo(x, yFront - 4);
                    ctx.lineTo(x, yFront + 2);
                    ctx.stroke();
                }
                ctx.restore();

                // Crewneck rim
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.lineWidth = 4.0;
                ctx.beginPath();
                ctx.moveTo(185, 34);
                ctx.quadraticCurveTo(210, 72, 256, 75);
                ctx.quadraticCurveTo(302, 72, 327, 34);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(185, 34);
                ctx.quadraticCurveTo(210, 72, 256, 75);
                ctx.quadraticCurveTo(302, 72, 327, 34);
                ctx.stroke();
            } else {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.lineWidth = 4.0;
                ctx.beginPath();
                ctx.moveTo(185, 34);
                ctx.quadraticCurveTo(210, 38, 256, 38);
                ctx.quadraticCurveTo(302, 38, 327, 34);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(185, 34);
                ctx.quadraticCurveTo(210, 38, 256, 38);
                ctx.quadraticCurveTo(302, 38, 327, 34);
                ctx.stroke();
            }
        }
    } else {
        if (isFemale) {
            // Left contoured side seam
            ctx.beginPath();
            ctx.moveTo(84, 192);
            ctx.bezierCurveTo(90, 260, 106, 310, 106, 350);
            ctx.bezierCurveTo(106, 390, 98, 435, 94, 468);
            ctx.stroke();

            // Right contoured side seam
            ctx.beginPath();
            ctx.moveTo(428, 192);
            ctx.bezierCurveTo(422, 260, 406, 310, 406, 350);
            ctx.bezierCurveTo(406, 390, 414, 435, 418, 468);
            ctx.stroke();

            drawNeedleStitches(134, 62, 180, 48);
            drawNeedleStitches(378, 62, 332, 48);
            drawNeedleStitches(132, 74, 88, 192);
            drawNeedleStitches(380, 74, 424, 192);

            ctx.save();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([2, 4]);
            ctx.beginPath();
            ctx.moveTo(96, 456);
            ctx.quadraticCurveTo(256, 470, 416, 456);
            ctx.stroke();
            ctx.restore();

            if (!isBack) {
                ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
                ctx.beginPath();
                ctx.moveTo(180, 48);
                ctx.quadraticCurveTo(256, 72, 332, 48);
                ctx.quadraticCurveTo(256, 36, 180, 48);
                ctx.closePath();
                ctx.fill();

                ctx.save();
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)';
                ctx.lineWidth = 1.5;
                for (let x = 188; x <= 324; x += 6) {
                    let dx = (x - 256) / 72;
                    let yFront = 86 - 38 * (1 - dx * dx);
                    ctx.beginPath();
                    ctx.moveTo(x, yFront - 4);
                    ctx.lineTo(x, yFront + 2);
                    ctx.stroke();
                }
                ctx.restore();

                ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.lineWidth = 3.5;
                ctx.beginPath();
                ctx.moveTo(180, 48);
                ctx.quadraticCurveTo(208, 84, 256, 86);
                ctx.quadraticCurveTo(304, 84, 332, 48);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(180, 48);
                ctx.quadraticCurveTo(208, 84, 256, 86);
                ctx.quadraticCurveTo(304, 84, 332, 48);
                ctx.stroke();
            } else {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.lineWidth = 3.5;
                ctx.beginPath();
                ctx.moveTo(180, 48);
                ctx.quadraticCurveTo(208, 54, 256, 54);
                ctx.quadraticCurveTo(304, 54, 332, 48);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(180, 48);
                ctx.quadraticCurveTo(208, 54, 256, 54);
                ctx.quadraticCurveTo(304, 54, 332, 48);
                ctx.stroke();
            }
        } else {
            // Sleeveless side seams
            ctx.beginPath();
            ctx.moveTo(66, 185);
            ctx.lineTo(76, 468);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(446, 185);
            ctx.lineTo(436, 468);
            ctx.stroke();

            drawNeedleStitches(122, 60, 172, 44);
            drawNeedleStitches(390, 60, 340, 44);
            drawNeedleStitches(120, 72, 70, 185);
            drawNeedleStitches(392, 72, 442, 185);

            ctx.save();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([2, 4]);
            ctx.beginPath();
            ctx.moveTo(78, 456);
            ctx.quadraticCurveTo(256, 470, 434, 456);
            ctx.stroke();
            ctx.restore();

            if (!isBack) {
                ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
                ctx.beginPath();
                ctx.moveTo(172, 44);
                ctx.quadraticCurveTo(256, 68, 340, 44);
                ctx.quadraticCurveTo(256, 32, 172, 44);
                ctx.closePath();
                ctx.fill();

                ctx.save();
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)';
                ctx.lineWidth = 1.5;
                for (let x = 180; x <= 332; x += 6) {
                    let dx = (x - 256) / 76;
                    let yFront = 82 - 38 * (1 - dx * dx);
                    ctx.beginPath();
                    ctx.moveTo(x, yFront - 4);
                    ctx.lineTo(x, yFront + 2);
                    ctx.stroke();
                }
                ctx.restore();

                ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.lineWidth = 3.5;
                ctx.beginPath();
                ctx.moveTo(172, 44);
                ctx.quadraticCurveTo(208, 80, 256, 82);
                ctx.quadraticCurveTo(304, 80, 340, 44);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(172, 44);
                ctx.quadraticCurveTo(208, 80, 256, 82);
                ctx.quadraticCurveTo(304, 80, 340, 44);
                ctx.stroke();
            } else {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.lineWidth = 3.5;
                ctx.beginPath();
                ctx.moveTo(172, 44);
                ctx.quadraticCurveTo(205, 52, 256, 52);
                ctx.quadraticCurveTo(307, 52, 340, 44);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(172, 44);
                ctx.quadraticCurveTo(205, 52, 256, 52);
                ctx.quadraticCurveTo(307, 52, 340, 44);
                ctx.stroke();
            }
        }
    }

    ctx.restore();
}

export function pathJerseySide(ctx, isRight = false) {
    ctx.beginPath();
    // Shoulder strap top
    ctx.moveTo(236, 52);
    ctx.lineTo(276, 52);
    // Back outer contour curving down along scapula to back hem
    ctx.bezierCurveTo(312, 110, 342, 220, 338, 320);
    ctx.bezierCurveTo(334, 380, 328, 440, 324, 468);
    // Bottom hem with athletic side vent notch
    ctx.lineTo(262, 468);
    ctx.lineTo(256, 456); // side vent notch peak
    ctx.lineTo(250, 468);
    ctx.lineTo(188, 468);
    // Front outer contour curving up across abdomen and chest
    ctx.bezierCurveTo(184, 440, 178, 380, 174, 320);
    ctx.bezierCurveTo(170, 220, 202, 110, 236, 52);
    ctx.closePath();
}

export function pathTshirtSide(ctx, isRight = false) {
    ctx.beginPath();
    // Shoulder top
    ctx.moveTo(226, 36);
    ctx.lineTo(286, 36);
    // Back outer contour curving down along back to hem
    ctx.bezierCurveTo(318, 100, 346, 220, 340, 330);
    ctx.bezierCurveTo(335, 390, 328, 445, 324, 486);
    // Bottom hem
    ctx.quadraticCurveTo(256, 492, 188, 486);
    // Front outer contour curving up across abdomen and chest
    ctx.bezierCurveTo(184, 445, 175, 390, 172, 330);
    ctx.bezierCurveTo(168, 220, 198, 100, 226, 36);
    ctx.closePath();
}

export function pathFemaleJerseySide(ctx, isRight = false) {
    ctx.beginPath();
    // Shoulder strap top
    ctx.moveTo(238, 52);
    ctx.lineTo(274, 52);
    // Back outer contour with athletic lumbar taper
    ctx.bezierCurveTo(310, 110, 336, 220, 332, 320);
    ctx.bezierCurveTo(328, 380, 322, 440, 318, 468);
    // Bottom hem with athletic side vent notch
    ctx.lineTo(262, 468);
    ctx.lineTo(256, 456); // notch peak
    ctx.lineTo(250, 468);
    ctx.lineTo(194, 468);
    // Front outer contour: tapered waist & subtle athletic bust curve
    ctx.bezierCurveTo(190, 440, 188, 390, 184, 340);
    ctx.bezierCurveTo(180, 290, 170, 240, 172, 210);
    ctx.bezierCurveTo(174, 160, 204, 105, 238, 52);
    ctx.closePath();
}

export function pathFemaleTshirtSide(ctx, isRight = false) {
    ctx.beginPath();
    // Shoulder top
    ctx.moveTo(230, 36);
    ctx.lineTo(282, 36);
    // Back outer contour
    ctx.bezierCurveTo(314, 100, 340, 220, 334, 330);
    ctx.bezierCurveTo(330, 390, 324, 445, 320, 486);
    // Bottom hem
    ctx.quadraticCurveTo(256, 492, 192, 486);
    // Front outer contour
    ctx.bezierCurveTo(188, 445, 182, 395, 178, 345);
    ctx.bezierCurveTo(174, 295, 168, 230, 170, 200);
    ctx.bezierCurveTo(172, 150, 202, 95, 230, 36);
    ctx.closePath();
}

function drawSidePattern(ctx, pattern, baseColor, accentColor, tertiaryColor) {
    if (pattern === 'panel') {
        // Side panel centered directly down the side seam (X = 256)
        ctx.fillStyle = accentColor;
        ctx.fillRect(201, 0, 110, 512);

        // Tertiary accent border stripes flanking the side panel
        ctx.fillStyle = tertiaryColor;
        ctx.fillRect(189, 0, 12, 512);
        ctx.fillRect(311, 0, 12, 512);
    }
    else if (pattern === 'stripes') {
        ctx.fillStyle = accentColor;
        for (let i = 0; i < 512; i += 64) {
            ctx.fillRect(i, 0, 24, 512);
        }
        ctx.fillStyle = tertiaryColor;
        for (let i = 24; i < 512; i += 64) {
            ctx.fillRect(i, 0, 6, 512);
        }
    }
    else if (pattern === 'diagonal') {
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 18;
        for (let i = -512; i < 1024; i += 75) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i + 512, 512);
            ctx.stroke();
        }
        ctx.strokeStyle = tertiaryColor;
        ctx.lineWidth = 6;
        for (let i = -512; i < 1024; i += 75) {
            ctx.beginPath();
            ctx.moveTo(i + 22, 0);
            ctx.lineTo(i + 22 + 512, 512);
            ctx.stroke();
        }
    }
    else if (pattern === 'gradient') {
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0, baseColor);
        grad.addColorStop(0.5, accentColor);
        grad.addColorStop(1, tertiaryColor);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 512);
    }
    else if (pattern === 'apex_gamer') {
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.moveTo(210, 0); ctx.lineTo(302, 0); ctx.lineTo(282, 512); ctx.lineTo(230, 512);
        ctx.closePath(); ctx.fill();

        ctx.fillStyle = tertiaryColor;
        ctx.beginPath();
        ctx.moveTo(198, 0); ctx.lineTo(210, 0); ctx.lineTo(230, 512); ctx.lineTo(218, 512);
        ctx.closePath(); ctx.fill();

        ctx.beginPath();
        ctx.moveTo(302, 0); ctx.lineTo(314, 0); ctx.lineTo(294, 512); ctx.lineTo(282, 512);
        ctx.closePath(); ctx.fill();
    }
    else if (pattern === 'carbon_scratch') {
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 3.5;
        for (let i = 0; i < 40; i++) {
            let x = 180 + (Math.sin(i * 9) * 0.5 + 0.5) * 150;
            let y = (i * 14) % 500;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + 20, y + 10);
            ctx.stroke();
        }
    }
    else {
        // Draw standard pattern across the side
        drawPattern(ctx, pattern, baseColor, accentColor, tertiaryColor);
    }
}

export function renderJersey2DSide(targetCanvas, options = {}, isRight = false) {
    if (!targetCanvas) {
        console.error("targetCanvas is null in renderJersey2DSide");
        return;
    }
    const ctx = targetCanvas.getContext('2d');
    const width = targetCanvas.width;
    const height = targetCanvas.height;

    const {
        baseColor = '#4F46E5',
        accentColor = '#7C3AED',
        tertiaryColor = '#ffffff',
        pattern = 'none',
        jerseyType = 'sleeveless',
        gender = 'male'
    } = options;

    const isTshirt = jerseyType === 'tshirt';
    const isFemale = gender === 'female';

    ctx.clearRect(0, 0, width, height);

    ctx.save();
    const scaleFactor = width / 512;
    ctx.scale(scaleFactor, scaleFactor);

    if (!isTshirt) {
        // 1. Armhole Hollow Interior (visible through sleeveless armhole opening)
        ctx.save();
        ctx.beginPath();
        if (isFemale) {
            ctx.moveTo(238, 52);
            ctx.bezierCurveTo(242, 115, 246, 160, 256, 182);
            ctx.bezierCurveTo(266, 160, 270, 115, 274, 52);
        } else {
            ctx.moveTo(236, 52);
            ctx.bezierCurveTo(240, 115, 245, 160, 256, 178);
            ctx.bezierCurveTo(267, 160, 272, 115, 276, 52);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fill();

        // Dark ribbing texture inside armhole
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1.5;
        const ribLimit = isFemale ? 174 : 170;
        for (let y = 65; y < ribLimit; y += 8) {
            ctx.beginPath();
            ctx.moveTo(246, y);
            ctx.lineTo(266, y);
            ctx.stroke();
        }
        ctx.restore();
    }

    // 2. Torso Silhouette Clip
    ctx.save();
    if (isTshirt) {
        if (isFemale) {
            pathFemaleTshirtSide(ctx, isRight);
        } else {
            pathTshirtSide(ctx, isRight);
        }
    } else {
        if (isFemale) {
            pathFemaleJerseySide(ctx, isRight);
        } else {
            pathJerseySide(ctx, isRight);
        }
    }
    ctx.clip();

    // Base color
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 512, 512);

    // Side Pattern (side panels, lateral stripes, etc.)
    drawSidePattern(ctx, pattern, baseColor, accentColor, tertiaryColor);

    // Multiply lighting: Cylindrical flank shading
    ctx.globalCompositeOperation = 'multiply';
    const sideGrad = ctx.createLinearGradient(170, 0, 340, 0);
    sideGrad.addColorStop(0, 'rgba(0, 0, 0, 0.40)');
    sideGrad.addColorStop(0.25, 'rgba(0, 0, 0, 0.05)');
    sideGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    sideGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0.05)');
    sideGrad.addColorStop(1, 'rgba(0, 0, 0, 0.40)');
    ctx.fillStyle = sideGrad;
    ctx.fillRect(0, 0, 512, 512);

    if (isTshirt) {
        // Lateral folds across T-shirt sleeve and waist
        if (isFemale) {
            drawEmbossedFold(ctx, 210, 150, 256, 165, 300, 155, 0.22, 0.10);
            drawEmbossedFold(ctx, 188, 280, 256, 290, 326, 282, 0.18, 0.08);
            drawEmbossedFold(ctx, 185, 360, 256, 370, 324, 362, 0.16, 0.07);
            drawEmbossedFold(ctx, 192, 430, 256, 440, 320, 432, 0.14, 0.06);
        } else {
            drawEmbossedFold(ctx, 210, 150, 256, 165, 300, 155, 0.22, 0.10);
            drawEmbossedFold(ctx, 185, 280, 256, 290, 328, 282, 0.18, 0.08);
            drawEmbossedFold(ctx, 188, 360, 256, 370, 326, 362, 0.16, 0.07);
            drawEmbossedFold(ctx, 190, 430, 256, 440, 324, 432, 0.14, 0.06);
        }
    } else {
        // Armpit hollow shadow
        const armHoleY = isFemale ? 182 : 178;
        const armpitGrad = ctx.createRadialGradient(256, armHoleY, 0, 256, armHoleY, 65);
        armpitGrad.addColorStop(0, 'rgba(0,0,0,0.45)');
        armpitGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = armpitGrad;
        ctx.fillRect(0, 0, 512, 512);

        // Lateral rib folds
        if (isFemale) {
            drawEmbossedFold(ctx, 188, 250, 256, 260, 324, 252, 0.18, 0.08);
            drawEmbossedFold(ctx, 185, 335, 256, 345, 326, 337, 0.18, 0.08);
            drawEmbossedFold(ctx, 192, 415, 256, 425, 320, 417, 0.16, 0.07);
        } else {
            drawEmbossedFold(ctx, 185, 250, 256, 260, 325, 252, 0.18, 0.08);
            drawEmbossedFold(ctx, 188, 330, 256, 340, 328, 332, 0.18, 0.08);
            drawEmbossedFold(ctx, 190, 410, 256, 420, 324, 412, 0.16, 0.07);
        }
    }

    // Screen highlight down the center lateral ridge
    ctx.globalCompositeOperation = 'screen';
    const highlightGrad = ctx.createLinearGradient(210, 0, 302, 0);
    highlightGrad.addColorStop(0, 'rgba(255,255,255,0)');
    highlightGrad.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    highlightGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = highlightGrad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.restore(); // end clip

    // 3. Side Seam & Tailoring Stitching Overlays
    if (isTshirt) {
        // Sleeve bottom cuff rim
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(196, 192);
        ctx.quadraticCurveTo(256, 202, 316, 192);
        ctx.stroke();

        // Sleeve cuff double stitching
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(198, 184);
        ctx.quadraticCurveTo(256, 194, 314, 184);
        ctx.stroke();
        ctx.restore();

        // Central vertical side seam below sleeve
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(256, 202);
        ctx.lineTo(256, 474);
        ctx.stroke();

        // Double needle topstitching flanking the side seam
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(252, 202);
        ctx.lineTo(252, 474);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(260, 202);
        ctx.lineTo(260, 474);
        ctx.stroke();
        ctx.restore();

        // Bottom hem double stitching
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.moveTo(190, 472);
        ctx.quadraticCurveTo(256, 478, 322, 472);
        ctx.stroke();
        ctx.restore();
    } else {
        const armHoleY = isFemale ? 182 : 178;
        // Central vertical side seam
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(256, armHoleY);
        ctx.lineTo(256, 456);
        ctx.stroke();

        // Double needle topstitching flanking the side seam
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(252, armHoleY + 2);
        ctx.lineTo(252, 458);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(260, armHoleY + 2);
        ctx.lineTo(260, 458);
        ctx.stroke();
        ctx.restore();

        // Armhole outer trim rim
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        if (isFemale) {
            ctx.moveTo(238, 52);
            ctx.bezierCurveTo(242, 115, 246, 160, 256, 182);
            ctx.bezierCurveTo(266, 160, 270, 115, 274, 52);
        } else {
            ctx.moveTo(236, 52);
            ctx.bezierCurveTo(240, 115, 245, 160, 256, 178);
            ctx.bezierCurveTo(267, 160, 272, 115, 276, 52);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        if (isFemale) {
            ctx.moveTo(238, 52);
            ctx.bezierCurveTo(242, 115, 246, 160, 256, 182);
            ctx.bezierCurveTo(266, 160, 270, 115, 274, 52);
        } else {
            ctx.moveTo(236, 52);
            ctx.bezierCurveTo(240, 115, 245, 160, 256, 178);
            ctx.bezierCurveTo(267, 160, 272, 115, 276, 52);
        }
        ctx.stroke();

        // Bottom hem double stitching
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        const hemLeft = isFemale ? 194 : 190;
        const hemRight = isFemale ? 318 : 324;
        ctx.moveTo(hemLeft, 456);
        ctx.lineTo(250, 456);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(262, 456);
        ctx.lineTo(hemRight, 456);
        ctx.stroke();
        ctx.restore();

        // Side vent reinforcement triangle
        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.beginPath();
        ctx.moveTo(256, 456);
        ctx.lineTo(250, 468);
        ctx.lineTo(262, 468);
        ctx.closePath();
        ctx.fill();
    }

    ctx.restore();
}

export function pathShorts(ctx, isBack = false) {
    ctx.beginPath();
    if (isBack) {
        ctx.moveTo(136, 68);
        ctx.quadraticCurveTo(256, 76, 376, 68);
    } else {
        ctx.moveTo(136, 72);
        ctx.quadraticCurveTo(256, 84, 376, 72);
    }
    ctx.bezierCurveTo(388, 170, 402, 310, 410, 460);
    ctx.quadraticCurveTo(345, 470, 280, 456);
    ctx.quadraticCurveTo(270, 365, 256, 305);
    ctx.quadraticCurveTo(242, 365, 232, 456);
    ctx.quadraticCurveTo(167, 470, 102, 460);
    ctx.bezierCurveTo(110, 310, 124, 170, 136, isBack ? 68 : 72);
    ctx.closePath();
}

export function pathFemaleShorts(ctx, isBack = false) {
    ctx.beginPath();
    if (isBack) {
        ctx.moveTo(144, 82);
        ctx.quadraticCurveTo(256, 90, 368, 82);
    } else {
        ctx.moveTo(144, 86);
        ctx.quadraticCurveTo(256, 98, 368, 86);
    }
    ctx.bezierCurveTo(380, 170, 392, 285, 398, 436);
    ctx.quadraticCurveTo(338, 444, 278, 432);
    ctx.quadraticCurveTo(268, 355, 256, 305);
    ctx.quadraticCurveTo(244, 355, 234, 432);
    ctx.quadraticCurveTo(174, 444, 114, 436);
    ctx.bezierCurveTo(120, 285, 132, 170, 144, isBack ? 82 : 86);
    ctx.closePath();
}

export function pathShortsSide(ctx, isRight = false) {
    ctx.beginPath();
    ctx.moveTo(186, 75);
    ctx.quadraticCurveTo(256, 70, 326, 72);
    ctx.bezierCurveTo(342, 175, 340, 310, 324, 458);
    ctx.lineTo(262, 458);
    ctx.lineTo(256, 426);
    ctx.lineTo(250, 458);
    ctx.lineTo(188, 458);
    ctx.bezierCurveTo(172, 310, 170, 175, 186, 75);
    ctx.closePath();
}

export function pathFemaleShortsSide(ctx, isRight = false) {
    ctx.beginPath();
    ctx.moveTo(192, 86);
    ctx.quadraticCurveTo(256, 82, 320, 84);
    ctx.bezierCurveTo(336, 180, 332, 295, 318, 436);
    ctx.lineTo(262, 436);
    ctx.lineTo(256, 408);
    ctx.lineTo(250, 436);
    ctx.lineTo(194, 436);
    ctx.bezierCurveTo(180, 295, 178, 180, 192, 86);
    ctx.closePath();
}

function drawShortsStitches(ctx, isFemale = false, isBack = false) {
    const waistY = isFemale ? (isBack ? 82 : 86) : (isBack ? 68 : 72);
    const hemY = isFemale ? 436 : 460;
    const crotchY = 305;

    // Waistband bottom stitch
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(136, waistY + 36);
    ctx.quadraticCurveTo(256, waistY + 44, 376, waistY + 36);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(136, waistY + 34);
    ctx.quadraticCurveTo(256, waistY + 42, 376, waistY + 34);
    ctx.stroke();
    ctx.restore();

    // Inseam stitches
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.30)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(256, crotchY);
    ctx.lineTo(234, hemY - 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(256, crotchY);
    ctx.lineTo(278, hemY - 6);
    ctx.stroke();
    ctx.restore();

    // Central crotch seam line
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(256, waistY + 36);
    ctx.lineTo(256, crotchY);
    ctx.stroke();
    ctx.restore();

    // Hem stitches
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(108, hemY - 14);
    ctx.quadraticCurveTo(167, hemY - 4, 230, hemY - 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(282, hemY - 14);
    ctx.quadraticCurveTo(345, hemY - 4, 404, hemY - 14);
    ctx.stroke();
    ctx.restore();
}

function drawShortsSideStitches(ctx, isFemale = false, isRight = false) {
    const waistY = isFemale ? 86 : 75;
    const slitY = isFemale ? 408 : 426;

    // Central lateral side seam
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(256, waistY + 34);
    ctx.lineTo(256, slitY);
    ctx.stroke();

    // Double needle topstitching flanking side seam
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(252, waistY + 34);
    ctx.lineTo(252, slitY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(260, waistY + 34);
    ctx.lineTo(260, slitY);
    ctx.stroke();
    ctx.restore();

    // V-notch slit reinforcement
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.moveTo(256, slitY);
    ctx.lineTo(250, slitY + 12);
    ctx.lineTo(262, slitY + 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

/** @param artwork optional pre-drawn shorts surface (the 3D texture canvas), reused as-is. */
export function renderShorts2D(targetCanvas, options = {}, isBack = false, artwork = null) {
    if (!targetCanvas) return;
    const ctx = targetCanvas.getContext('2d');
    const width = targetCanvas.width;
    const height = targetCanvas.height;
    ctx.clearRect(0, 0, width, height);

    const isFemale = options && options.gender === 'female';
    const scaleFactor = width / 512;

    let designCanvas = artwork;
    if (!designCanvas) {
        designCanvas = getScratchCanvas('shortsArtwork');
        drawRawShortsDesign(designCanvas.getContext('2d'), options, isBack);
    }

    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);

    if (isFemale) {
        pathFemaleShorts(ctx, isBack);
    } else {
        pathShorts(ctx, isBack);
    }
    ctx.clip();

    ctx.drawImage(designCanvas, 0, 0, 512, 512);

    // Cylindrical shadow across thighs
    ctx.globalCompositeOperation = 'multiply';
    const flankGrad = ctx.createLinearGradient(0, 0, 512, 0);
    flankGrad.addColorStop(0, 'rgba(0, 0, 0, 0.32)');
    flankGrad.addColorStop(0.2, 'rgba(0, 0, 0, 0.05)');
    flankGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    flankGrad.addColorStop(0.8, 'rgba(0, 0, 0, 0.05)');
    flankGrad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
    ctx.fillStyle = flankGrad;
    ctx.fillRect(0, 0, 512, 512);

    // Groin / inseam shadow
    const groinGrad = ctx.createRadialGradient(256, 305, 5, 256, 320, 110);
    groinGrad.addColorStop(0, 'rgba(0, 0, 0, 0.40)');
    groinGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = groinGrad;
    ctx.fillRect(0, 0, 512, 512);

    // Realistic fabric folds across thighs
    drawEmbossedFold(ctx, 160, 240, 200, 265, 240, 250, 0.16, 0.08);
    drawEmbossedFold(ctx, 352, 240, 312, 265, 272, 250, 0.16, 0.08);
    drawEmbossedFold(ctx, 150, 350, 190, 375, 230, 360, 0.14, 0.07);
    drawEmbossedFold(ctx, 362, 350, 322, 375, 282, 360, 0.14, 0.07);

    // Screen highlights over quad convexities
    ctx.globalCompositeOperation = 'screen';
    const highlightGrad = ctx.createLinearGradient(130, 0, 380, 0);
    highlightGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    highlightGrad.addColorStop(0.25, 'rgba(255, 255, 255, 0.08)');
    highlightGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    highlightGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.08)');
    highlightGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = highlightGrad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.restore();

    // Seams and stitches
    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);
    drawShortsStitches(ctx, isFemale, isBack);
    ctx.restore();
}

export function renderShorts2DSide(targetCanvas, options = {}, isRight = false) {
    if (!targetCanvas) return;
    const ctx = targetCanvas.getContext('2d');
    const width = targetCanvas.width;
    const height = targetCanvas.height;
    ctx.clearRect(0, 0, width, height);

    const isFemale = options && options.gender === 'female';
    const scaleFactor = width / 512;

    const matchJersey = options.matchJerseyColors !== false;
    const baseColor = matchJersey ? (options.baseColor || '#4F46E5') : (options.shortsBaseColor || options.baseColor || '#4F46E5');
    const accentColor = matchJersey ? (options.accentColor || '#7C3AED') : (options.shortsAccentColor || options.accentColor || '#7C3AED');
    const tertiaryColor = options.tertiaryColor || '#ffffff';
    const pattern = options.pattern || 'none';

    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);

    if (isFemale) {
        pathFemaleShortsSide(ctx, isRight);
    } else {
        pathShortsSide(ctx, isRight);
    }
    ctx.clip();

    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 512, 512);

    // Draw side pattern on shorts (centered at X = 256)
    drawSidePattern(ctx, pattern, baseColor, accentColor, tertiaryColor);

    // Waistband at top
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 65, 512, 40);
    ctx.fillStyle = tertiaryColor;
    ctx.fillRect(0, 80, 512, 6);

    // Bottom hem trim
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 442, 512, 30);
    ctx.fillStyle = tertiaryColor;
    ctx.fillRect(0, 436, 512, 6);

    // Side lighting
    ctx.globalCompositeOperation = 'multiply';
    const flankGrad = ctx.createLinearGradient(170, 0, 340, 0);
    flankGrad.addColorStop(0, 'rgba(0, 0, 0, 0.35)');
    flankGrad.addColorStop(0.3, 'rgba(0, 0, 0, 0.05)');
    flankGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    flankGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.05)');
    flankGrad.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
    ctx.fillStyle = flankGrad;
    ctx.fillRect(0, 0, 512, 512);

    drawEmbossedFold(ctx, 205, 250, 256, 260, 305, 252, 0.18, 0.08);
    drawEmbossedFold(ctx, 200, 360, 256, 370, 310, 362, 0.16, 0.07);

    ctx.restore();

    // Side stitches and V-notch slit accent
    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);
    drawShortsSideStitches(ctx, isFemale, isRight);
    ctx.restore();
}

/** Draws the jersey and shorts pieces onto `ctx` at their UNIFORM_LAYOUT slots (shorts on top). */
function compositeUniform(ctx, width, height, jerseyCanvas, shortsCanvas) {
    const kx = width / SURFACE_SIZE;
    const ky = height / SURFACE_SIZE;
    [[jerseyCanvas, UNIFORM_LAYOUT.jersey], [shortsCanvas, UNIFORM_LAYOUT.shorts]].forEach(([piece, slot]) => {
        ctx.drawImage(
            piece,
            slot.offsetX * kx,
            slot.offsetY * ky,
            SURFACE_SIZE * slot.scale * kx,
            SURFACE_SIZE * slot.scale * ky
        );
    });
}

/** @param artwork optional `{ jersey, shorts }` pre-drawn surfaces for this face (the 3D texture canvases). */
export function renderUniform2D(targetCanvas, options = {}, isBack = false, artwork = null) {
    if (!targetCanvas) return;
    const ctx = targetCanvas.getContext('2d');
    const width = targetCanvas.width;
    const height = targetCanvas.height;
    ctx.clearRect(0, 0, width, height);

    const jerseyCanvas = getScratchCanvas('uniformJersey');
    renderJersey2D(jerseyCanvas, options, isBack, artwork ? artwork.jersey : null);

    const shortsCanvas = getScratchCanvas('uniformShorts');
    renderShorts2D(shortsCanvas, options, isBack, artwork ? artwork.shorts : null);

    compositeUniform(ctx, width, height, jerseyCanvas, shortsCanvas);
}

export function renderUniform2DSide(targetCanvas, options = {}, isRight = false) {
    if (!targetCanvas) return;
    const ctx = targetCanvas.getContext('2d');
    const width = targetCanvas.width;
    const height = targetCanvas.height;
    ctx.clearRect(0, 0, width, height);

    const jerseySideCanvas = getScratchCanvas('uniformJerseySide');
    renderJersey2DSide(jerseySideCanvas, options, isRight);

    const shortsSideCanvas = getScratchCanvas('uniformShortsSide');
    renderShorts2DSide(shortsSideCanvas, options, isRight);

    compositeUniform(ctx, width, height, jerseySideCanvas, shortsSideCanvas);
}


function drawEmbossedFold(ctx, x1, y1, cx, cy, x2, y2, shadowOpacity, highlightOpacity) {
    ctx.save();
    ctx.strokeStyle = `rgba(0, 0, 0, ${shadowOpacity})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();

    ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = `rgba(255, 255, 255, ${highlightOpacity})`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x1 - 2, y1 - 2);
    ctx.quadraticCurveTo(cx - 2, cy - 2, x2 - 2, y2 - 2);
    ctx.stroke();
    ctx.restore();
}

function getFontString(type, fontStyle, customFont = '', numSizeVal = 140) {
    let base = 'sans-serif';
    if (customFont) {
        base = `"${customFont}", sans-serif`;
    } else {
        if (fontStyle === 'retro') {
            base = '"Graduate", sans-serif';
        } else if (fontStyle === 'impact') {
            base = '"Bebas Neue", sans-serif';
        } else if (fontStyle === 'cyber') {
            base = '"Orbitron", sans-serif';
        } else if (fontStyle === 'esports') {
            base = '"Teko", sans-serif';
        } else if (fontStyle === 'stencil') {
            base = 'Impact, Arial Black, sans-serif';
        } else if (fontStyle === 'athletic') {
            base = '"Courier New", Courier, monospace';
        } else if (fontStyle === 'tech') {
            base = '"Arial Black", Gadget, sans-serif';
        }
    }

    const isItalic = fontStyle === 'stencil' || type === 'sponsor';
    const weight = 'bold';
    const italicStr = isItalic ? 'italic ' : '';

    if (type === 'number') return `${weight} ${italicStr}${numSizeVal}px ${base}`;
    if (type === 'number_back') return `${weight} ${italicStr}${Math.round(numSizeVal * 1.15)}px ${base}`;
    if (type === 'name') return `${weight} ${italicStr}${numSizeVal !== 140 ? numSizeVal : 38}px ${base}`;
    if (type === 'team') return `bold ${numSizeVal !== 140 ? numSizeVal : 32}px ${base}`;
    if (type === 'sponsor') return `bold italic ${numSizeVal !== 140 ? numSizeVal : 36}px ${base}`;
    if (type === 'shorts_text') return `bold ${italicStr}${numSizeVal || 32}px ${base}`;
    return `bold ${numSizeVal !== 140 ? numSizeVal : 24}px ${base}`;
}


function drawArchedText(ctx, text, x, y, radius, startAngle, font, fillStyle, strokeStyle) {
    ctx.font = font;
    ctx.fillStyle = fillStyle;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (strokeStyle) {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = 8;
    }

    const chars = text.split('');
    const numChars = chars.length;
    const angleRange = Math.min(Math.PI * 0.45, numChars * 0.08);
    const startRad = startAngle - angleRange / 2;
    const stepRad = angleRange / (numChars - 1 || 1);

    for (let i = 0; i < numChars; i++) {
        const charAngle = startRad + i * stepRad;
        ctx.save();
        ctx.translate(x + Math.cos(charAngle) * radius, y + Math.sin(charAngle) * radius);
        ctx.rotate(charAngle + Math.PI / 2);
        if (strokeStyle) {
            ctx.strokeText(chars[i], 0, 0);
        }
        ctx.fillText(chars[i], 0, 0);
        ctx.restore();
    }
}

function drawLogo(ctx, logoType, x, y, size, primaryColor, secondaryColor, customLogoImage) {
    ctx.save();
    ctx.translate(x, y);

    if (logoType === 'custom') {
        if (customLogoImage) {
            ctx.drawImage(customLogoImage, -size / 2, -size / 2, size, size);
        } else {
            ctx.strokeStyle = primaryColor;
            ctx.lineWidth = 2;
            ctx.strokeRect(-size / 2, -size / 2, size, size);
        }
    }
    else if (logoType === 'shield') {
        ctx.fillStyle = primaryColor;
        ctx.strokeStyle = secondaryColor;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-size / 2, -size / 2);
        ctx.lineTo(size / 2, -size / 2);
        ctx.lineTo(size / 2, 0);
        ctx.quadraticCurveTo(size / 2, size / 2, 0, size * 0.65);
        ctx.quadraticCurveTo(-size / 2, size / 2, -size / 2, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = primaryColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-size / 2.5, -size / 2.5);
        ctx.lineTo(size / 2.5, -size / 2.5);
        ctx.lineTo(size / 2.5, 0);
        ctx.quadraticCurveTo(size / 2.5, size / 2.5, 0, size * 0.55);
        ctx.quadraticCurveTo(-size / 2.5, size / 2.5, -size / 2.5, 0);
        ctx.closePath();
        ctx.stroke();
    }
    else if (logoType === 'star') {
        ctx.fillStyle = primaryColor;
        ctx.strokeStyle = secondaryColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        let rot = Math.PI / 2 * 3;
        let cx = 0, cy = 0;
        let spikes = 5;
        let outerRadius = size / 2;
        let innerRadius = size / 4;
        let step = Math.PI / spikes;
        for (let i = 0; i < spikes; i++) {
            cx = Math.cos(rot) * outerRadius;
            cy = Math.sin(rot) * outerRadius;
            ctx.lineTo(cx, cy);
            rot += step;
            cx = Math.cos(rot) * innerRadius;
            cy = Math.sin(rot) * innerRadius;
            ctx.lineTo(cx, cy);
            rot += step;
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    }
    else if (logoType === 'flame') {
        ctx.fillStyle = primaryColor;
        ctx.strokeStyle = secondaryColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, size * 0.5);
        ctx.bezierCurveTo(-size * 0.5, size * 0.3, -size * 0.4, -size * 0.1, -size * 0.1, -size * 0.5);
        ctx.bezierCurveTo(-size * 0.15, -size * 0.05, -size * 0.1, size * 0.1, 0, size * 0.15);
        ctx.bezierCurveTo(size * 0.1, size * 0.1, size * 0.15, -size * 0.05, size * 0.1, -size * 0.5);
        ctx.bezierCurveTo(size * 0.4, -size * 0.1, size * 0.5, size * 0.3, 0, size * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    }
    else if (logoType === 'eagle') {
        ctx.fillStyle = primaryColor;
        ctx.strokeStyle = secondaryColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-size * 0.4, -size * 0.15);
        ctx.lineTo(-size * 0.15, -size * 0.35);
        ctx.lineTo(size * 0.15, -size * 0.35);
        ctx.quadraticCurveTo(size * 0.45, -size * 0.15, size * 0.35, size * 0.1);
        ctx.lineTo(size * 0.05, 0.0);
        ctx.lineTo(size * 0.15, -size * 0.1);
        ctx.quadraticCurveTo(-size * 0.05, -size * 0.05, -size * 0.1, size * 0.3);
        ctx.lineTo(-size * 0.35, size * 0.3);
        ctx.lineTo(-size * 0.25, size * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = secondaryColor;
        ctx.beginPath();
        ctx.arc(size * 0.08, -size * 0.2, size * 0.05, 0, Math.PI * 2);
        ctx.fill();
    }
    else if (logoType === 'vortex') {
        ctx.strokeStyle = primaryColor;
        ctx.lineWidth = 6;
        ctx.beginPath();
        for (let i = 0; i < 40; i++) {
            let angle = 0.25 * i;
            let r = (size / 2) * (i / 40);
            let cx = Math.cos(angle) * r;
            let cy = Math.sin(angle) * r;
            if (i === 0) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
        }
        ctx.stroke();

        ctx.strokeStyle = secondaryColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < 40; i++) {
            let angle = 0.25 * i + Math.PI;
            let r = (size / 2) * (i / 40);
            let cx = Math.cos(angle) * r;
            let cy = Math.sin(angle) * r;
            if (i === 0) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
        }
        ctx.stroke();
    }

    ctx.restore();
}

function drawPattern(ctx, pattern, baseColor, accentColor, tertiaryColor) {
    let seed = 42;
    function random() {
        let x = Math.sin(seed++) * 10000;
        return x - Math.floor(x);
    }

    if (pattern === 'stripes') {
        ctx.fillStyle = accentColor;
        for (let i = 0; i < 512; i += 64) {
            ctx.fillRect(i, 0, 24, 512);
        }
        ctx.fillStyle = tertiaryColor;
        for (let i = 24; i < 512; i += 64) {
            ctx.fillRect(i, 0, 6, 512);
        }
    }
    else if (pattern === 'diagonal') {
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 20;
        for (let i = -512; i < 1024; i += 80) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i + 512, 512);
            ctx.stroke();
        }
        ctx.strokeStyle = tertiaryColor;
        ctx.lineWidth = 6;
        for (let i = -512; i < 1024; i += 80) {
            ctx.beginPath();
            ctx.moveTo(i + 25, 0);
            ctx.lineTo(i + 25 + 512, 512);
            ctx.stroke();
        }
    }
    else if (pattern === 'panel') {
        // Lateral outer side panels matching jersey flanks, sleeves, and shorts seam
        ctx.fillStyle = accentColor;
        ctx.fillRect(0, 0, 146, 512);
        ctx.fillRect(366, 0, 146, 512);
        ctx.fillStyle = tertiaryColor;
        ctx.fillRect(146, 0, 12, 512);
        ctx.fillRect(354, 0, 12, 512);
    }
    else if (pattern === 'gradient') {
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0, baseColor);
        grad.addColorStop(0.5, accentColor);
        grad.addColorStop(1, tertiaryColor);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 512);
    }
    else if (pattern === 'thunderstorm') {
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.moveTo(0, 120);
        ctx.lineTo(160, 60);
        ctx.lineTo(130, 190);
        ctx.lineTo(260, 110);
        ctx.lineTo(210, 270);
        ctx.lineTo(360, 160);
        ctx.lineTo(290, 420);
        ctx.lineTo(512, 320);
        ctx.lineTo(512, 512);
        ctx.lineTo(0, 512);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = tertiaryColor;
        ctx.beginPath();
        ctx.moveTo(0, 220);
        ctx.lineTo(140, 170);
        ctx.lineTo(110, 280);
        ctx.lineTo(230, 220);
        ctx.lineTo(190, 350);
        ctx.lineTo(330, 270);
        ctx.lineTo(270, 450);
        ctx.lineTo(512, 400);
        ctx.lineTo(512, 512);
        ctx.lineTo(0, 512);
        ctx.closePath();
        ctx.fill();
    }
    else if (pattern === 'paint_splatter') {
        seed = 15;
        ctx.fillStyle = accentColor;
        for (let i = 0; i < 9; i++) {
            let cx = random() * 512;
            let cy = random() * 512;
            let r = 18 + random() * 32;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = tertiaryColor;
            for (let j = 0; j < 5; j++) {
                let dcx = cx + (random() - 0.5) * r * 2.8;
                let dcy = cy + (random() - 0.5) * r * 2.8;
                let dr = 2 + random() * 6;
                ctx.beginPath();
                ctx.arc(dcx, dcy, dr, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = accentColor;
        }
    }
    else if (pattern === 'apex_gamer') {
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(130, 0); ctx.lineTo(50, 512); ctx.lineTo(0, 512);
        ctx.closePath(); ctx.fill();

        ctx.beginPath();
        ctx.moveTo(512, 0); ctx.lineTo(382, 0); ctx.lineTo(462, 512); ctx.lineTo(512, 512);
        ctx.closePath(); ctx.fill();

        ctx.fillStyle = tertiaryColor;
        ctx.beginPath();
        ctx.moveTo(130, 0); ctx.lineTo(150, 0); ctx.lineTo(65, 512); ctx.lineTo(50, 512);
        ctx.closePath(); ctx.fill();

        ctx.beginPath();
        ctx.moveTo(382, 0); ctx.lineTo(362, 0); ctx.lineTo(447, 512); ctx.lineTo(462, 512);
        ctx.closePath(); ctx.fill();

        ctx.fillStyle = accentColor;
        for (let i = 120; i < 420; i += 32) {
            let dist = Math.abs(i - 270) / 150;
            let alpha = 1.0 - dist;
            ctx.globalAlpha = Math.max(0, alpha);
            ctx.fillRect(206, i, 100, 10);
        }
        ctx.globalAlpha = 1.0;
    }
    else if (pattern === 'vortex_swoosh') {
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.moveTo(0, 160);
        ctx.bezierCurveTo(140, 190, 190, 360, 0, 460);
        ctx.lineTo(0, 512); ctx.lineTo(140, 512);
        ctx.bezierCurveTo(240, 390, 190, 210, 0, 160);
        ctx.closePath(); ctx.fill();

        ctx.fillStyle = tertiaryColor;
        ctx.beginPath();
        ctx.moveTo(512, 160);
        ctx.bezierCurveTo(372, 190, 322, 360, 512, 460);
        ctx.lineTo(512, 512); ctx.lineTo(372, 512);
        ctx.bezierCurveTo(272, 390, 322, 210, 512, 160);
        ctx.closePath(); ctx.fill();
    }
    else if (pattern === 'carbon_scratch') {
        seed = 45;
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 4;
        for (let i = 0; i < 70; i++) {
            let x = random() * 512;
            let y = random() * 512;
            let len = 20 + random() * 25;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + len, y + len * 0.45);
            ctx.stroke();
        }
        ctx.strokeStyle = tertiaryColor;
        ctx.lineWidth = 2;
        for (let i = 0; i < 45; i++) {
            let x = random() * 512;
            let y = random() * 512;
            let len = 15 + random() * 20;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + len, y + len * 0.45);
            ctx.stroke();
        }
    }
    else if (pattern === 'digi_camo') {
        seed = 80;
        const choices = [accentColor, tertiaryColor, baseColor];
        for (let i = 0; i < 220; i++) {
            let x = Math.floor(random() * 16) * 32;
            let y = Math.floor(random() * 16) * 32;
            let w = (1 + Math.floor(random() * 2)) * 32;
            let h = (1 + Math.floor(random() * 2)) * 32;
            ctx.fillStyle = choices[Math.floor(random() * choices.length)];
            ctx.globalAlpha = 0.35 + random() * 0.4;
            ctx.fillRect(x, y, w, h);
        }
        ctx.globalAlpha = 1.0;
    }
    else if (pattern === 'retro_halftone') {
        ctx.fillStyle = accentColor;
        for (let y = 15; y < 512; y += 28) {
            let r = Math.max(0.5, (1.0 - y / 512) * 13);
            for (let x = 15; x < 512; x += 28) {
                ctx.beginPath();
                ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.fillStyle = tertiaryColor;
        for (let y = 497; y > 0; y -= 28) {
            let r = Math.max(0.5, (y / 512) * 11);
            for (let x = 29; x < 512; x += 28) {
                ctx.beginPath();
                ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
    else if (pattern === 'cyber_grid') {
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.5;
        for (let x = 32; x < 512; x += 64) {
            ctx.beginPath();
            ctx.moveTo(x, 0); ctx.lineTo(x, 512);
            ctx.stroke();
        }
        for (let y = 32; y < 512; y += 64) {
            ctx.beginPath();
            ctx.moveTo(0, y); ctx.lineTo(512, y);
            ctx.stroke();
        }

        seed = 120;
        ctx.fillStyle = tertiaryColor;
        for (let i = 0; i < 18; i++) {
            let bx = Math.floor(random() * 8) * 64 + 10;
            let by = Math.floor(random() * 8) * 64 + 10;
            ctx.globalAlpha = 0.2 + random() * 0.5;
            ctx.fillRect(bx, by, 44, 44);
        }
        ctx.globalAlpha = 1.0;
    }
    else if (pattern === 'tidal_wave') {
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 7;
        for (let y = -80; y < 580; y += 90) {
            ctx.beginPath();
            for (let x = 0; x <= 512; x += 12) {
                let waveY = y + Math.sin(x * 0.015) * 22;
                if (x === 0) ctx.moveTo(x, waveY);
                else ctx.lineTo(x, waveY);
            }
            ctx.stroke();
        }

        ctx.strokeStyle = tertiaryColor;
        ctx.lineWidth = 3.5;
        for (let y = -35; y < 580; y += 90) {
            ctx.beginPath();
            for (let x = 0; x <= 512; x += 12) {
                let waveY = y + Math.sin(x * 0.015 + Math.PI) * 18;
                if (x === 0) ctx.moveTo(x, waveY);
                else ctx.lineTo(x, waveY);
            }
            ctx.stroke();
        }
    }
    else if (pattern.startsWith('param_')) {
        const parts = pattern.split('_');
        const style = parts[1];
        if (style === 'stripes') {
            const width = parseInt(parts[2]) || 16;
            const angle = parseInt(parts[3]) || 0;
            ctx.save();
            ctx.translate(256, 256);
            ctx.rotate(angle * Math.PI / 180);
            ctx.fillStyle = accentColor;
            for (let y = -800; y < 800; y += width * 2) {
                ctx.fillRect(-800, y, 1600, width);
            }
            ctx.fillStyle = tertiaryColor;
            for (let y = -800 + width; y < 800; y += width * 2) {
                ctx.fillRect(-800, y, 1600, Math.max(1, Math.round(width * 0.2)));
            }
            ctx.restore();
        }
        else if (style === 'grid') {
            const size = parseInt(parts[2]) || 32;
            const weight = parseInt(parts[3]) || 2;
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = weight;
            for (let x = size; x < 512; x += size) {
                ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
            }
            for (let y = size; y < 512; y += size) {
                ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
            }
            ctx.strokeStyle = tertiaryColor;
            ctx.lineWidth = Math.max(1, Math.round(weight * 0.5));
            for (let x = size / 2; x < 512; x += size) {
                ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
            }
            for (let y = size / 2; y < 512; y += size) {
                ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
            }
        }
        else if (style === 'dots') {
            const radius = parseInt(parts[2]) || 4;
            const spacing = parseInt(parts[3]) || 32;
            ctx.fillStyle = accentColor;
            for (let y = spacing / 2; y < 512; y += spacing) {
                for (let x = spacing / 2; x < 512; x += spacing) {
                    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
                }
            }
            ctx.fillStyle = tertiaryColor;
            for (let y = spacing / 2 + spacing / 2; y < 512; y += spacing) {
                for (let x = spacing / 2 + spacing / 2; x < 512; x += spacing) {
                    ctx.beginPath(); ctx.arc(x, y, Math.max(1, radius * 0.5), 0, Math.PI * 2); ctx.fill();
                }
            }
        }
        else if (style === 'chevrons') {
            const spacing = parseInt(parts[2]) || 40;
            const weight = parseInt(parts[3]) || 4;
            const dir = parts[4] || 'up';
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = weight;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            const isUp = (dir === 'up');
            const isDown = (dir === 'down');
            for (let y = -200; y < 700; y += spacing) {
                ctx.beginPath();
                if (isUp || isDown) {
                    const peak = isUp ? y : y + spacing / 2;
                    ctx.moveTo(0, y + spacing);
                    ctx.lineTo(256, peak);
                    ctx.lineTo(512, y + spacing);
                } else {
                    ctx.moveTo(0, y);
                    ctx.lineTo(256, y + spacing / 2);
                    ctx.lineTo(0, y + spacing);
                }
                ctx.stroke();
            }
        }
        else if (style === 'waves') {
            const freq = parseInt(parts[2]) || 20;
            const amp = parseInt(parts[3]) || 20;
            const dir = parts[4] || 'h';
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = 4;
            const isVert = (dir === 'v');
            for (let i = -50; i < 600; i += 40) {
                ctx.beginPath();
                for (let t = 0; t <= 512; t += 10) {
                    let waveVal = i + Math.sin(t * (freq / 1000)) * amp;
                    if (t === 0) {
                        if (isVert) ctx.moveTo(waveVal, t);
                        else ctx.moveTo(t, waveVal);
                    } else {
                        if (isVert) ctx.lineTo(waveVal, t);
                        else ctx.lineTo(t, waveVal);
                    }
                }
                ctx.stroke();
            }
        }
        else if (style === 'diamonds') {
            const size = parseInt(parts[2]) || 32;
            const weight = parseInt(parts[3]) || 2;
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = weight;
            ctx.save();
            ctx.translate(256, 256);
            ctx.rotate(Math.PI / 4);
            for (let x = -800; x < 800; x += size) {
                ctx.beginPath(); ctx.moveTo(x, -800); ctx.lineTo(x, 800); ctx.stroke();
            }
            for (let y = -800; y < 800; y += size) {
                ctx.beginPath(); ctx.moveTo(-800, y); ctx.lineTo(800, y); ctx.stroke();
            }
            ctx.restore();
        }
        else if (style === 'hex') {
            const size = parseInt(parts[2]) || 32;
            const weight = parseInt(parts[3]) || 2;
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = weight;
            const h = size * Math.sqrt(3);
            for (let row = -2; row * size * 1.5 < 600; row++) {
                let y = row * size * 1.5;
                let offset = (row % 2 === 0) ? 0 : h / 2;
                for (let col = -2; col * h < 600; col++) {
                    let x = col * h + offset;
                    ctx.beginPath();
                    for (let a = 0; a < 6; a++) {
                        let angle = a * Math.PI / 3;
                        let hx = x + Math.cos(angle) * size;
                        let hy = y + Math.sin(angle) * size;
                        if (a === 0) ctx.moveTo(hx, hy);
                        else ctx.lineTo(hx, hy);
                    }
                    ctx.closePath();
                    ctx.stroke();
                }
            }
        }
        else if (style === 'stars') {
            const count = parseInt(parts[2]) || 25;
            const size = parseInt(parts[3]) || 24;
            ctx.fillStyle = accentColor;
            seed = 99;
            for (let i = 0; i < count; i++) {
                let sx = random() * 512;
                let sy = random() * 512;
                ctx.beginPath();
                for (let j = 0; j < 5; j++) {
                    let angle = (j * 4 * Math.PI) / 5 - Math.PI / 2;
                    let px = sx + Math.cos(angle) * (size / 2);
                    let py = sy + Math.sin(angle) * (size / 2);
                    if (j === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                    let angle2 = angle + Math.PI / 5;
                    let px2 = sx + Math.cos(angle2) * (size / 4);
                    let py2 = sy + Math.sin(angle2) * (size / 4);
                    ctx.lineTo(px2, py2);
                }
                ctx.closePath();
                ctx.fill();
            }
        }
        else if (style === 'rings') {
            const count = parseInt(parts[2]) || 25;
            const size = parseInt(parts[3]) || 24;
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = 3;
            seed = 150;
            for (let i = 0; i < count; i++) {
                let rx = random() * 512;
                let ry = random() * 512;
                ctx.beginPath();
                ctx.arc(rx, ry, size / 2, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
    }
}