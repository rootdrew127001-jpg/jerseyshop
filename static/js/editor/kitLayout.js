/**
 * kitLayout.js — shared 2D geometry for the kit preview.
 *
 * Every number that BOTH the renderers (textureBuilder.js) and the editor's drag
 * hit-testing (editor.js) must agree on lives here, so they cannot drift apart.
 *
 * Coordinates are in "surface space": the 512×512 garment canvas that is drawn
 * once per change and used both as the 3D texture and as the 2D preview artwork.
 */

export const SURFACE_SIZE = 512;

/** The back name is drawn on an arc; its stored Y is the arc centre, this far below the letters. */
export const BACK_NAME_ARC_RADIUS = 260;

const UNIFORM_SCALE = 0.58;
const UNIFORM_OFFSET_X = (SURFACE_SIZE - SURFACE_SIZE * UNIFORM_SCALE) / 2;
const IDENTITY = Object.freeze({ scale: 1, offsetX: 0, offsetY: 0 });

/** Where each garment sits when the full kit (jersey above shorts) is composed on one canvas. */
export const UNIFORM_LAYOUT = Object.freeze({
    jersey: Object.freeze({ scale: UNIFORM_SCALE, offsetX: UNIFORM_OFFSET_X, offsetY: 8 }),
    shorts: Object.freeze({ scale: UNIFORM_SCALE, offsetX: UNIFORM_OFFSET_X, offsetY: 210 })
});

/** Which garments each preview mode (`design.viewPiece`) shows, and the surface → preview transform. */
export const PIECE_LAYOUTS = Object.freeze({
    full: UNIFORM_LAYOUT,
    jersey: Object.freeze({ jersey: IDENTITY }),
    shorts: Object.freeze({ shorts: IDENTITY })
});

export function resolvePiece(piece) {
    return Object.prototype.hasOwnProperty.call(PIECE_LAYOUTS, piece) ? piece : 'full';
}

const pick = (value, fallback) => (value !== undefined ? value : fallback);
const textLength = (text) => (text || '').length;
const frontNumberSize = (d) => pick(d.frontNumberSize, d.numberSize || 140);
const backNumberSize = (d) => pick(d.backNumberSize, d.numberSize || 140);
const square = (size) => ({ width: size, height: size });

/**
 * Every draggable decoration, per face, in hit-test priority order.
 *  - garment:       which surface it is printed on ('jersey' | 'shorts')
 *  - xKey / yKey:   the design fields that store its position
 *  - anchorOffsetY: stored Y minus the visual centre (only the arched back name needs one)
 *  - box(design):   its approximate hit box in surface pixels
 * To make a new element draggable, add one entry here — no other code changes.
 */
export const DRAGGABLE_ELEMENTS = Object.freeze({
    front: Object.freeze([
        {
            name: 'teamName', garment: 'jersey', xKey: 'teamX', yKey: 'teamY', defaultX: 256, defaultY: 96,
            isVisible: (d) => d.showFrontText && d.frontText,
            box: (d) => ({ width: Math.max(100, textLength(d.frontText) * 20), height: 40 })
        },
        {
            name: 'sponsorText', garment: 'jersey', xKey: 'sponsorX', yKey: 'sponsorY', defaultX: 256, defaultY: 222,
            isVisible: (d) => d.showSponsor && d.sponsorText,
            box: (d) => ({ width: Math.max(120, textLength(d.sponsorText) * 22), height: 44 })
        },
        {
            name: 'logo', garment: 'jersey', xKey: 'logoX', yKey: 'logoY', defaultX: 256, defaultY: 155,
            isVisible: (d) => d.logo && d.logo !== 'none',
            box: (d) => square(pick(d.logoSize, 60))
        },
        {
            name: 'number', garment: 'jersey', xKey: 'numberX', yKey: 'numberY', defaultX: 256, defaultY: 340,
            isVisible: (d) => d.showFrontNumber,
            box: (d) => {
                const size = frontNumberSize(d);
                return { width: Math.max(80, textLength(d.number) * size * 0.5), height: size * 0.8 };
            }
        },
        {
            name: 'shortsNumber', garment: 'shorts', xKey: 'shortsNumberX', yKey: 'shortsNumberY', defaultX: 127, defaultY: 385,
            isVisible: (d) => d.showShortsNumber !== false && d.number,
            box: (d) => {
                const size = pick(d.shortsNumberSize, 54);
                return { width: Math.max(50, (d.number || '23').length * size * 0.65), height: size * 0.9 };
            }
        },
        {
            name: 'shortsLogo', garment: 'shorts', xKey: 'shortsLogoX', yKey: 'shortsLogoY', defaultX: 385, defaultY: 385,
            isVisible: (d) => d.showShortsLogo !== false && d.logo && d.logo !== 'none',
            box: (d) => square(pick(d.shortsLogoSize, 46))
        },
        {
            name: 'shortsText', garment: 'shorts', xKey: 'shortsTextX', yKey: 'shortsTextY', defaultX: 385, defaultY: 320,
            isVisible: (d) => d.showShortsText && d.shortsText,
            box: (d) => {
                const size = pick(d.shortsTextSize, 32);
                return { width: Math.max(50, textLength(d.shortsText) * size * 0.65), height: size * 0.9 };
            }
        }
    ]),
    back: Object.freeze([
        {
            name: 'backName', garment: 'jersey', xKey: 'backNameX', yKey: 'backNameY', defaultX: 256, defaultY: 380,
            anchorOffsetY: BACK_NAME_ARC_RADIUS,
            isVisible: (d) => d.showBackText && d.backName,
            box: (d) => ({ width: Math.max(120, textLength(d.backName) * 22), height: 44 })
        },
        {
            name: 'backNumber', garment: 'jersey', xKey: 'backNumberX', yKey: 'backNumberY', defaultX: 256, defaultY: 290,
            isVisible: (d) => d.showBackNumber,
            box: (d) => {
                const size = backNumberSize(d);
                return { width: Math.max(80, textLength(d.number) * size * 0.5), height: size * 0.8 };
            }
        },
        {
            name: 'shortsBackNumber', garment: 'shorts', xKey: 'shortsBackNumberX', yKey: 'shortsBackNumberY', defaultX: 385, defaultY: 385,
            isVisible: (d) => d.showShortsBackNumber && d.number,
            box: (d) => {
                const size = pick(d.shortsBackNumberSize, 54);
                return { width: Math.max(50, (d.number || '23').length * size * 0.65), height: size * 0.9 };
            }
        },
        {
            name: 'shortsBackText', garment: 'shorts', xKey: 'shortsBackTextX', yKey: 'shortsBackTextY', defaultX: 256, defaultY: 385,
            isVisible: (d) => d.showShortsBackText && d.shortsBackText,
            box: (d) => {
                const size = pick(d.shortsBackTextSize, 32);
                return { width: Math.max(50, textLength(d.shortsBackText) * size * 0.65), height: size * 0.9 };
            }
        }
    ])
});

/**
 * Hit boxes for the draggable elements visible on one face ('front' | 'back')
 * in the active preview mode, in preview-canvas pixels (512 space).
 */
export function getDragTargets(design, face) {
    const layout = PIECE_LAYOUTS[resolvePiece(design.viewPiece)];
    const targets = [];
    for (const spec of DRAGGABLE_ELEMENTS[face] || []) {
        const transform = layout[spec.garment];
        if (!transform || !spec.isVisible(design)) continue;
        const surfaceX = pick(design[spec.xKey], spec.defaultX);
        const surfaceY = pick(design[spec.yKey], spec.defaultY) - (spec.anchorOffsetY || 0);
        const { width, height } = spec.box(design);
        targets.push({
            spec,
            scale: transform.scale,
            surfaceX,
            surfaceY,
            x: transform.offsetX + surfaceX * transform.scale,
            y: transform.offsetY + surfaceY * transform.scale,
            width: width * transform.scale,
            height: height * transform.scale
        });
    }
    return targets;
}

/** First target under the pointer (list order = priority), or null. */
export function findDragTarget(targets, x, y) {
    return targets.find(t =>
        x >= t.x - t.width / 2 && x <= t.x + t.width / 2 &&
        y >= t.y - t.height / 2 && y <= t.y + t.height / 2
    ) || null;
}

/** The design patch for moving `target` by (dx, dy) preview pixels, clamped inside the garment. */
export function dragPatch(target, dx, dy) {
    const clamp = (v) => Math.round(Math.max(10, Math.min(SURFACE_SIZE - 10, v)));
    const x = clamp(target.surfaceX + dx / target.scale);
    const y = clamp(target.surfaceY + dy / target.scale);
    return {
        [target.spec.xKey]: x,
        [target.spec.yKey]: y + (target.spec.anchorOffsetY || 0)
    };
}
