/**
 * DesignStore — the single source of truth for the kit being edited.
 *
 * Pattern: Observer. This class is the Subject; the 2D preview, the 3D viewer
 * (both through KitRenderer) and autosave are its observers. UI handlers never
 * render or save directly — they call `update()`, and every observer hears about
 * the same change. 2D and 3D therefore cannot drift: neither can be updated
 * without the other one being told.
 *
 * The state object keeps ONE identity for the whole session (`replace()` mutates
 * it in place), so `window.currentDesign` and any other long-lived reference
 * always points at the live design.
 */

export const DEFAULT_COORDS = Object.freeze({
    numberSize: 140,
    frontNumberSize: 140,
    backNumberSize: 140,
    outlineWeight: 8,
    customFont: '',
    logoSize: 60,
    logoX: 256,
    logoY: 155,
    sponsorX: 256,
    sponsorY: 222,
    numberX: 256,
    numberY: 340,
    teamX: 256,
    teamY: 96,
    backNameX: 256,
    backNameY: 380,
    backNumberX: 256,
    backNumberY: 290,
    // Shorts front coordinates & sizes
    shortsNumberX: 127,
    shortsNumberY: 385,
    shortsNumberSize: 54,
    shortsLogoX: 385,
    shortsLogoY: 385,
    shortsLogoSize: 46,
    shortsText: '',
    showShortsText: false,
    shortsTextX: 385,
    shortsTextY: 320,
    shortsTextSize: 32,
    // Shorts back coordinates & sizes
    shortsBackNumberX: 385,
    shortsBackNumberY: 385,
    shortsBackNumberSize: 54,
    showShortsBackNumber: false,
    shortsBackText: '',
    showShortsBackText: false,
    shortsBackTextX: 256,
    shortsBackTextY: 385,
    shortsBackTextSize: 32
});

export const BASE_DESIGN_DEFAULTS = Object.freeze({
    gender: 'male',
    jerseyType: 'sleeveless',
    baseColor: '#4F46E5',
    accentColor: '#7C3AED',
    tertiaryColor: '#ffffff',
    pattern: 'none',
    logo: 'none',
    font: 'athletic',
    finish: 'matte',
    fabricType: 'Dri-FIT',
    showroom: 'cyber',
    frontText: 'TEAM',
    backName: 'PLAYER',
    number: '23',
    sponsorText: '',
    showFrontText: true,
    showFrontNumber: true,
    showBackText: true,
    showBackNumber: true,
    showSponsor: false,
    skinTone: 'black',
    // Shorts settings
    matchJerseyColors: true,
    shortsBaseColor: '#4F46E5',
    shortsAccentColor: '#7C3AED',
    showShortsLogo: true,
    showShortsNumber: true,
    viewPiece: 'full' // 'full' | 'jersey' | 'shorts'
});

export const VIEW_PIECES = Object.freeze(['full', 'jersey', 'shorts']);

/** A fresh, fully populated design, optionally overlaid with saved/partial values. */
export function createDefaultDesign(overrides = {}) {
    return { ...BASE_DESIGN_DEFAULTS, ...DEFAULT_COORDS, ...overrides };
}

/**
 * Enforces the "shorts follow the jersey" rule on `design` in place.
 * Returns the keys it changed, so observers also hear about derived updates.
 */
export function applyShortsColorRule(design) {
    const changed = [];
    const set = (key, value) => {
        if (design[key] !== value) {
            design[key] = value;
            changed.push(key);
        }
    };
    if (design.matchJerseyColors !== false) {
        set('shortsBaseColor', design.baseColor);
        set('shortsAccentColor', design.accentColor);
    } else {
        set('shortsBaseColor', design.shortsBaseColor || design.baseColor);
        set('shortsAccentColor', design.shortsAccentColor || design.accentColor);
    }
    return changed;
}

export class DesignStore {
    #state;
    #listeners = new Set();

    constructor(initial = createDefaultDesign()) {
        this.#state = { ...initial };
        applyShortsColorRule(this.#state);
    }

    /** The live design. Read it freely; change it only through update()/replace(). */
    get state() {
        return this.#state;
    }

    /** A detached shallow copy that is safe to mutate (previews, API payloads). */
    snapshot() {
        return { ...this.#state };
    }

    /**
     * Merges `patch` into the design and notifies observers with the keys that
     * actually changed. Nothing changed → no notification, no re-render.
     */
    update(patch, meta = {}) {
        const changed = [];
        for (const [key, value] of Object.entries(patch || {})) {
            if (this.#state[key] !== value) {
                this.#state[key] = value;
                changed.push(key);
            }
        }
        if (changed.length === 0) return changed;
        changed.push(...applyShortsColorRule(this.#state));
        this.#notify(changed, meta);
        return changed;
    }

    /**
     * Swaps in a whole new design (draft load, reset, random, AI) while keeping the
     * same object identity. Observers receive `null`, meaning "everything changed".
     */
    replace(next, meta = {}) {
        const incoming = { ...next }; // copy first: `next` may be the live state itself
        for (const key of Object.keys(this.#state)) {
            delete this.#state[key];
        }
        Object.assign(this.#state, incoming);
        applyShortsColorRule(this.#state);
        this.#notify(null, meta);
    }

    /** Re-broadcasts after legacy code mutated `state` directly (key unknown → everything). */
    touch(meta = {}) {
        applyShortsColorRule(this.#state);
        this.#notify(null, meta);
    }

    /** Registers an observer `(state, changedKeys | null, meta) => void`; returns an unsubscribe function. */
    subscribe(listener) {
        this.#listeners.add(listener);
        return () => this.#listeners.delete(listener);
    }

    #notify(changedKeys, meta) {
        for (const listener of this.#listeners) {
            try {
                listener(this.#state, changedKeys, meta);
            } catch (err) {
                // One broken observer (e.g. a 2D draw error) must not stop the others (3D, autosave).
                console.error('[DesignStore] observer failed:', err);
            }
        }
    }
}
