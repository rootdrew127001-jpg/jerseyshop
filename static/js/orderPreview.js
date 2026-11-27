/**
 * Order Preview & Design Specification Renderer
 * Renders 2D Front & Back visual kit canvases (Full Kit, Jersey Only, Shorts Only)
 * and comprehensive human-readable product specifications.
 */

window.OrderPreview = (function () {
    const ordersCache = {};
    const ordersPieceCache = {};
    const loadedGoogleFonts = new Set(['Graduate', 'Bebas Neue', 'Orbitron', 'Teko', 'Inter']);
    const pendingFontLoads = {};

    function ensureCustomFontLoaded(customFont, onLoaded) {
        const fontName = (customFont || '').trim();
        if (!fontName || fontName === 'None' || loadedGoogleFonts.has(fontName)) return;

        if (!pendingFontLoads[fontName]) {
            pendingFontLoads[fontName] = new Promise((resolve) => {
                const encoded = encodeURIComponent(fontName).replace(/%20/g, '+');
                const href = `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;700;900&display=swap`;
                if (!document.querySelector(`link[href="${href}"]`)) {
                    const link = document.createElement('link');
                    link.rel = 'stylesheet';
                    link.href = href;
                    link.onload = () => resolve();
                    link.onerror = () => resolve();
                    document.head.appendChild(link);
                } else {
                    resolve();
                }
            }).then(() => {
                if (document.fonts && document.fonts.load) {
                    return Promise.all([
                        document.fonts.load(`bold 48px "${fontName}"`),
                        document.fonts.load(`bold 32px "${fontName}"`)
                    ]).catch(() => {});
                }
            }).then(() => {
                loadedGoogleFonts.add(fontName);
            });
        }

        if (typeof onLoaded === 'function') {
            pendingFontLoads[fontName].then(onLoaded);
        }
    }

    function parseOrderNotes(notesString = '', order = {}) {
        const defaults = {
            size: 'M',
            finish: 'matte',
            fabricType: (order && order.fabric_type) ? order.fabric_type : 'Dri-FIT',
            logo: 'none',
            font: 'athletic',
            customFont: 'None',
            frontNumberSize: 140,
            backNumberSize: 140,
            outlineWeight: 8,
            tertiaryColor: '#ffffff',
            baseColor: order.base_color || '#4F46E5',
            accentColor: order.accent_color || '#7C3AED',
            pattern: (order.pattern || 'none').trim().toLowerCase(),
            number: order.player_number || '23',
            sponsorText: 'None',
            showSponsor: false,
            frontText: order.team_name || 'TEAM',
            showFrontText: true,
            backName: 'PLAYER',
            showBackText: true,
            showFrontNumber: true,
            showBackNumber: true,
            logoX: 256, logoY: 150,
            sponsorX: 256, sponsorY: 220,
            numberX: 256, numberY: 340,
            teamX: 256, teamY: 90,
            backNameX: 256, backNameY: 380,
            backNumberX: 256, backNumberY: 290,
            // Shorts defaults
            hasShorts: false,
            matchJerseyColors: true,
            shortsBaseColor: order.base_color || '#4F46E5',
            shortsAccentColor: order.accent_color || '#7C3AED',
            showShortsLogo: true,
            showShortsNumber: true,
            showShortsText: false,
            shortsText: '',
            shortsNumberX: 127,
            shortsNumberY: 385,
            shortsNumberSize: 54,
            shortsLogoX: 385,
            shortsLogoY: 385,
            shortsLogoSize: 46,
            shortsTextX: 385,
            shortsTextY: 320,
            shortsTextSize: 32,
            userNotes: '',
            piece: 'full',
            rawNotes: notesString || ''
        };

        let detectedPiece = 'full';
        if (order && order.outfit_piece) {
            detectedPiece = String(order.outfit_piece).toLowerCase();
        } else if (order && order.pricing_breakdown) {
            try {
                const bd = typeof order.pricing_breakdown === 'string' ? JSON.parse(order.pricing_breakdown) : order.pricing_breakdown;
                if (bd && bd.outfit_piece) detectedPiece = String(bd.outfit_piece).toLowerCase();
            } catch (e) {}
        }
        const pieceMatch = (notesString || '').match(/Piece:\s*(Full Kit|Jersey Only|Shorts Only|full|jersey|shorts)/i);
        if (pieceMatch) {
            const raw = pieceMatch[1].toLowerCase();
            if (raw.includes('short')) detectedPiece = 'shorts';
            else if (raw.includes('jersey') || raw.includes('top')) detectedPiece = 'jersey';
            else detectedPiece = 'full';
        }
        if (detectedPiece.includes('short')) detectedPiece = 'shorts';
        else if (detectedPiece.includes('jersey') || detectedPiece.includes('top')) detectedPiece = 'jersey';
        else detectedPiece = 'full';
        defaults.piece = detectedPiece;

        if (!notesString) return defaults;

        const result = { ...defaults };

        const coordMatch = notesString.match(/Coordinates:\s*\[([^\]]+)\]/i);
        if (coordMatch) {
            const coordStr = coordMatch[1];
            const fLogo = coordStr.match(/F-Logo:\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:\s*\((\d+)px\))?/i);
            if (fLogo) {
                result.logoX = parseFloat(fLogo[1]);
                result.logoY = parseFloat(fLogo[2]);
                if (fLogo[3]) result.logoSize = parseInt(fLogo[3], 10);
            }
            const fSponsor = coordStr.match(/F-Sponsor:\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
            if (fSponsor) { result.sponsorX = parseFloat(fSponsor[1]); result.sponsorY = parseFloat(fSponsor[2]); }
            const fNum = coordStr.match(/F-Num:\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
            if (fNum) { result.numberX = parseFloat(fNum[1]); result.numberY = parseFloat(fNum[2]); }
            const fTeam = coordStr.match(/F-Team:\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
            if (fTeam) { result.teamX = parseFloat(fTeam[1]); result.teamY = parseFloat(fTeam[2]); }
            const bName = coordStr.match(/B-Name:\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
            if (bName) { result.backNameX = parseFloat(bName[1]); result.backNameY = parseFloat(bName[2]); }
            const bNum = coordStr.match(/B-Num:\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
            if (bNum) { result.backNumberX = parseFloat(bNum[1]); result.backNumberY = parseFloat(bNum[2]); }
        }

        // Shorts specs parsing
        const shortsMatch = notesString.match(/Shorts:\s*\[([^\]]+)\]/i);
        if (shortsMatch) {
            result.hasShorts = true;
            const sStr = shortsMatch[1];
            const mMatch = sStr.match(/Match:\s*(true|false)/i);
            if (mMatch) result.matchJerseyColors = mMatch[1].toLowerCase() === 'true';

            const baseMatch = sStr.match(/Base:\s*(#[0-9a-fA-F]+)/i);
            if (baseMatch) result.shortsBaseColor = baseMatch[1];

            const accMatch = sStr.match(/Accent:\s*(#[0-9a-fA-F]+)/i);
            if (accMatch) result.shortsAccentColor = accMatch[1];

            const logoMatch = sStr.match(/Logo:\s*(true|false)/i);
            if (logoMatch) result.showShortsLogo = logoMatch[1].toLowerCase() === 'true';

            const numMatch = sStr.match(/Num:\s*(true|false)/i);
            if (numMatch) result.showShortsNumber = numMatch[1].toLowerCase() === 'true';

            const textMatch = sStr.match(/Text:\s*"([^"]*)"(?:\s*\(Show:\s*(true|false)\))?/i);
            if (textMatch) {
                result.shortsText = textMatch[1];
                if (textMatch[2]) result.showShortsText = textMatch[2].toLowerCase() === 'true';
                else if (result.shortsText) result.showShortsText = true;
            }
        }

        const sCoordMatch = notesString.match(/ShortsCoords:\s*\[([^\]]+)\]/i);
        if (sCoordMatch) {
            const scStr = sCoordMatch[1];
            const scNum = scStr.match(/Num:\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:\s*\((\d+)px\))?/i);
            if (scNum) {
                result.shortsNumberX = parseFloat(scNum[1]);
                result.shortsNumberY = parseFloat(scNum[2]);
                if (scNum[3]) result.shortsNumberSize = parseInt(scNum[3], 10);
            }
            const scLogo = scStr.match(/Logo:\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:\s*\((\d+)px\))?/i);
            if (scLogo) {
                result.shortsLogoX = parseFloat(scLogo[1]);
                result.shortsLogoY = parseFloat(scLogo[2]);
                if (scLogo[3]) result.shortsLogoSize = parseInt(scLogo[3], 10);
            }
            const scText = scStr.match(/Text:\s*(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:\s*\((\d+)px\))?/i);
            if (scText) {
                result.shortsTextX = parseFloat(scText[1]);
                result.shortsTextY = parseFloat(scText[2]);
                if (scText[3]) result.shortsTextSize = parseInt(scText[3], 10);
            }
        }

        const cleanNotes = notesString.replace(/Coordinates:\s*\[[^\]]+\]/gi, '').replace(/ShortsCoords:\s*\[[^\]]+\]/gi, '').replace(/Shorts:\s*\[[^\]]+\]/gi, '');

        const getVal = (key) => {
            const m = cleanNotes.match(new RegExp(`(?:^|\\||\\s)${key}:\\s*([^|]+)`, 'i'));
            return m ? m[1].trim() : null;
        };

        const size = getVal('Size'); if (size) result.size = size;
        const finish = getVal('Finish'); if (finish) result.finish = finish;
        const fabric = getVal('Fabric'); if (fabric && (!order || !order.fabric_type)) result.fabricType = fabric;
        const logo = getVal('Logo'); if (logo) result.logo = logo.toLowerCase();
        const font = getVal('Font'); if (font) result.font = font.toLowerCase();
        const customFont = getVal('CustomFont'); if (customFont) result.customFont = customFont;
        const tertiary = getVal('Tertiary'); if (tertiary) result.tertiaryColor = tertiary;
        const outline = getVal('Outline'); if (outline) result.outlineWeight = parseInt(outline) || 8;

        const numSize = getVal('NumSize');
        if (numSize) {
            const nsMatch = numSize.match(/F-(\d+)\/B-(\d+)/i);
            if (nsMatch) {
                result.frontNumberSize = parseInt(nsMatch[1]);
                result.backNumberSize = parseInt(nsMatch[2]);
            }
        }

        const parseElementWithShow = (key) => {
            const m = cleanNotes.match(new RegExp(`(?:^|\\||\\s)${key}:\\s*([^(|]+)(?:\\(Show:\\s*(true|false)\\))?`, 'i'));
            if (m) {
                let v = m[1].trim().replace(/^["']+|["']+$/g, '');
                return {
                    val: v,
                    show: m[2] !== undefined ? m[2].toLowerCase() === 'true' : true
                };
            }
            return null;
        };

        const sponsorData = parseElementWithShow('Sponsor');
        if (sponsorData) {
            result.sponsorText = sponsorData.val === 'None' ? '' : sponsorData.val;
            result.showSponsor = sponsorData.show && result.sponsorText !== '' && result.sponsorText !== 'None';
        }

        const frontTextData = parseElementWithShow('FrontText');
        if (frontTextData) {
            result.frontText = frontTextData.val === 'None' ? '' : frontTextData.val;
            result.showFrontText = frontTextData.show;
        }

        const backNameData = parseElementWithShow('BackName');
        if (backNameData) {
            result.backName = backNameData.val === 'None' ? '' : backNameData.val;
            result.showBackText = backNameData.show;
        }

        const fNumMatch = cleanNotes.match(/FrontNum:\s*(?:\(Show:\s*(true|false)\))/i);
        if (fNumMatch) result.showFrontNumber = fNumMatch[1].toLowerCase() === 'true';

        const bNumMatch = cleanNotes.match(/BackNum:\s*(?:\(Show:\s*(true|false)\))/i);
        if (bNumMatch) result.showBackNumber = bNumMatch[1].toLowerCase() === 'true';

        const jTypeMatch = cleanNotes.match(/JerseyType:\s*([^,\n|]+)/i);
        if (jTypeMatch) result.jerseyType = jTypeMatch[1].trim().toLowerCase();
        else result.jerseyType = 'sleeveless';

        const fitMatch = cleanNotes.match(/(?:Fit|ModelFit|Gender):\s*([^|]+)/i);
        if (fitMatch) {
            const fVal = fitMatch[1].trim().toLowerCase();
            if (fVal.includes('women') || fVal.includes('female')) {
                result.gender = 'female';
                result.isFemale = true;
            } else {
                result.gender = 'male';
                result.isFemale = false;
            }
        } else if (order.gender) {
            result.gender = order.gender.toLowerCase();
            result.isFemale = result.gender === 'female';
        } else {
            result.gender = 'male';
            result.isFemale = false;
        }

        if (result.isFemale && !coordMatch) {
            result.frontNumberSize = numSize ? result.frontNumberSize : 124;
            result.backNumberSize = numSize ? result.backNumberSize : 124;
            result.teamY = 98;
            result.numberY = 336;
            result.logoY = 158;
            result.sponsorY = 222;
            result.backNumberY = 285;
            result.backNameY = 375;
            if (!result.logoSize) result.logoSize = 54;
        }

        const notePattern = getVal('Pattern');
        if ((!result.pattern || result.pattern === 'none') && notePattern) {
            result.pattern = notePattern.trim().toLowerCase();
        }

        const userNotesMatch = cleanNotes.match(/(?:CustomerNotes|Notes):\s*(.*)$/i);
        if (userNotesMatch) result.userNotes = userNotesMatch[1].trim().replace(/^["']+|["']+$/g, '');

        if (result.matchJerseyColors !== false) {
            result.shortsBaseColor = result.baseColor;
            result.shortsAccentColor = result.accentColor;
        }

        return result;
    }

    function pathJersey(ctx, isBack = false) {
        ctx.beginPath();
        if (isBack) {
            ctx.moveTo(256, 52);
            ctx.quadraticCurveTo(205, 52, 172, 44);
        } else {
            ctx.moveTo(256, 82);
            ctx.quadraticCurveTo(208, 80, 172, 44);
        }
        ctx.lineTo(122, 60);
        ctx.bezierCurveTo(145, 115, 120, 160, 66, 185);
        ctx.lineTo(76, 468);
        ctx.quadraticCurveTo(256, 482, 436, 468);
        ctx.lineTo(446, 185);
        ctx.bezierCurveTo(392, 160, 367, 115, 390, 60);
        ctx.lineTo(340, 44);
        if (isBack) {
            ctx.quadraticCurveTo(307, 52, 256, 52);
        } else {
            ctx.quadraticCurveTo(304, 80, 256, 82);
        }
        ctx.closePath();
    }

    function pathTshirt(ctx, isBack = false) {
        ctx.beginPath();
        if (isBack) {
            ctx.moveTo(256, 38);
            ctx.quadraticCurveTo(210, 38, 185, 34);
        } else {
            ctx.moveTo(256, 75);
            ctx.quadraticCurveTo(210, 72, 185, 34);
        }
        ctx.lineTo(112, 30);
        ctx.lineTo(15, 90);
        ctx.lineTo(31, 185);
        ctx.bezierCurveTo(70, 195, 100, 205, 123, 210);
        ctx.bezierCurveTo(128, 280, 136, 380, 145, 486);
        ctx.quadraticCurveTo(256, 494, 367, 486);
        ctx.bezierCurveTo(376, 380, 384, 280, 389, 210);
        ctx.bezierCurveTo(412, 205, 442, 195, 481, 185);
        ctx.lineTo(497, 90);
        ctx.lineTo(400, 30);
        ctx.lineTo(327, 34);
        if (isBack) {
            ctx.quadraticCurveTo(302, 38, 256, 38);
        } else {
            ctx.quadraticCurveTo(302, 72, 256, 75);
        }
        ctx.closePath();
    }

    function pathShorts(ctx, isBack = false) {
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

    function pathFemaleJersey(ctx, isBack = false) {
        ctx.beginPath();
        if (isBack) {
            ctx.moveTo(256, 54);
            ctx.quadraticCurveTo(208, 54, 180, 48);
        } else {
            ctx.moveTo(256, 86);
            ctx.quadraticCurveTo(208, 84, 180, 48);
        }
        ctx.lineTo(134, 62);
        ctx.bezierCurveTo(150, 115, 130, 165, 84, 192);
        ctx.bezierCurveTo(90, 260, 106, 310, 106, 350);
        ctx.bezierCurveTo(106, 390, 98, 435, 94, 468);
        ctx.quadraticCurveTo(256, 482, 418, 468);
        ctx.bezierCurveTo(414, 435, 406, 390, 406, 350);
        ctx.bezierCurveTo(406, 310, 422, 260, 428, 192);
        ctx.bezierCurveTo(382, 165, 362, 115, 378, 62);
        ctx.lineTo(332, 48);
        if (isBack) {
            ctx.quadraticCurveTo(304, 54, 256, 54);
        } else {
            ctx.quadraticCurveTo(304, 84, 256, 86);
        }
        ctx.closePath();
    }

    function pathFemaleTshirt(ctx, isBack = false) {
        ctx.beginPath();
        if (isBack) {
            ctx.moveTo(256, 40);
            ctx.quadraticCurveTo(210, 40, 185, 36);
        } else {
            ctx.moveTo(256, 80);
            ctx.quadraticCurveTo(210, 76, 185, 36);
        }
        ctx.lineTo(120, 34);
        ctx.lineTo(34, 96);
        ctx.lineTo(48, 180);
        ctx.bezierCurveTo(80, 190, 106, 200, 128, 206);
        ctx.bezierCurveTo(134, 275, 146, 340, 146, 365);
        ctx.bezierCurveTo(146, 395, 140, 445, 138, 486);
        ctx.quadraticCurveTo(256, 494, 374, 486);
        ctx.bezierCurveTo(372, 445, 366, 395, 366, 365);
        ctx.bezierCurveTo(366, 340, 378, 275, 384, 206);
        ctx.bezierCurveTo(406, 200, 432, 190, 464, 180);
        ctx.lineTo(478, 96);
        ctx.lineTo(392, 34);
        ctx.lineTo(327, 36);
        if (isBack) {
            ctx.quadraticCurveTo(302, 40, 256, 40);
        } else {
            ctx.quadraticCurveTo(302, 76, 256, 80);
        }
        ctx.closePath();
    }

    function pathFemaleShorts(ctx, isBack = false) {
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
        const fs = (fontStyle || '').toLowerCase();
        if (customFont && customFont !== 'None') {
            base = `"${customFont}", sans-serif`;
        } else {
            if (fs === 'retro') base = '"Graduate", sans-serif';
            else if (fs === 'impact') base = '"Bebas Neue", sans-serif';
            else if (fs === 'cyber') base = '"Orbitron", sans-serif';
            else if (fs === 'esports') base = '"Teko", sans-serif';
            else if (fs === 'stencil') base = 'Impact, Arial Black, sans-serif';
            else if (fs === 'athletic') base = '"Courier New", Courier, monospace';
            else if (fs === 'tech') base = '"Arial Black", Gadget, sans-serif';
        }

        const isItalic = fs === 'stencil' || type === 'sponsor';
        const weight = 'bold';
        const italicStr = isItalic ? 'italic ' : '';

        if (type === 'number') return `${weight} ${italicStr}${numSizeVal}px ${base}`;
        if (type === 'number_back') return `${weight} ${italicStr}${Math.round(numSizeVal * 1.15)}px ${base}`;
        if (type === 'name') return `${weight} ${italicStr}38px ${base}`;
        if (type === 'team') return `bold 32px ${base}`;
        if (type === 'sponsor') return `bold italic 36px ${base}`;
        if (type === 'shorts_text') return `bold ${italicStr}${numSizeVal || 32}px ${base}`;
        return `bold 24px ${base}`;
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
            if (strokeStyle) ctx.strokeText(chars[i], 0, 0);
            ctx.fillText(chars[i], 0, 0);
            ctx.restore();
        }
    }

    function drawLogo(ctx, logoType, x, y, size, primaryColor, secondaryColor) {
        ctx.save();
        ctx.translate(x, y);

        const type = (logoType || '').toLowerCase();

        if (type === 'shield') {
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
        } else if (type === 'star') {
            ctx.fillStyle = primaryColor;
            ctx.strokeStyle = secondaryColor;
            ctx.lineWidth = 3;
            ctx.beginPath();
            let rot = Math.PI / 2 * 3;
            let spikes = 5, outerRadius = size / 2, innerRadius = size / 4;
            let step = Math.PI / spikes;
            for (let i = 0; i < spikes; i++) {
                ctx.lineTo(Math.cos(rot) * outerRadius, Math.sin(rot) * outerRadius);
                rot += step;
                ctx.lineTo(Math.cos(rot) * innerRadius, Math.sin(rot) * innerRadius);
                rot += step;
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        } else if (type === 'flame') {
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
        } else if (type === 'eagle') {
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
        } else if (type === 'vortex') {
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

        const pat = (pattern || 'none').toLowerCase();

        if (pat === 'stripes') {
            ctx.fillStyle = accentColor;
            for (let i = 0; i < 512; i += 64) ctx.fillRect(i, 0, 24, 512);
            ctx.fillStyle = tertiaryColor;
            for (let i = 24; i < 512; i += 64) ctx.fillRect(i, 0, 6, 512);
        } else if (pat === 'diagonal') {
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = 20;
            for (let i = -512; i < 1024; i += 80) {
                ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 512, 512); ctx.stroke();
            }
            ctx.strokeStyle = tertiaryColor;
            ctx.lineWidth = 6;
            for (let i = -512; i < 1024; i += 80) {
                ctx.beginPath(); ctx.moveTo(i + 25, 0); ctx.lineTo(i + 25 + 512, 512); ctx.stroke();
            }
        } else if (pat === 'panel') {
            ctx.fillStyle = accentColor;
            ctx.fillRect(0, 0, 146, 512);
            ctx.fillRect(366, 0, 146, 512);
            ctx.fillStyle = tertiaryColor;
            ctx.fillRect(146, 0, 12, 512);
            ctx.fillRect(354, 0, 12, 512);
        } else if (pat === 'gradient') {
            const grad = ctx.createLinearGradient(0, 0, 0, 512);
            grad.addColorStop(0, baseColor);
            grad.addColorStop(0.5, accentColor);
            grad.addColorStop(1, tertiaryColor);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, 512, 512);
        } else if (pat === 'thunderstorm') {
            ctx.fillStyle = accentColor;
            ctx.beginPath();
            ctx.moveTo(0, 120); ctx.lineTo(160, 60); ctx.lineTo(130, 190); ctx.lineTo(260, 110);
            ctx.lineTo(210, 270); ctx.lineTo(360, 160); ctx.lineTo(290, 420); ctx.lineTo(512, 320);
            ctx.lineTo(512, 512); ctx.lineTo(0, 512);
            ctx.closePath(); ctx.fill();

            ctx.fillStyle = tertiaryColor;
            ctx.beginPath();
            ctx.moveTo(0, 220); ctx.lineTo(140, 170); ctx.lineTo(110, 280); ctx.lineTo(230, 220);
            ctx.lineTo(190, 350); ctx.lineTo(330, 270); ctx.lineTo(270, 450); ctx.lineTo(512, 400);
            ctx.lineTo(512, 512); ctx.lineTo(0, 512);
            ctx.closePath(); ctx.fill();
        } else if (pat === 'paint_splatter') {
            seed = 15;
            ctx.fillStyle = accentColor;
            for (let i = 0; i < 9; i++) {
                let cx = random() * 512;
                let cy = random() * 512;
                let r = 18 + random() * 32;
                ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

                ctx.fillStyle = tertiaryColor;
                for (let j = 0; j < 5; j++) {
                    let dcx = cx + (random() - 0.5) * r * 2.8;
                    let dcy = cy + (random() - 0.5) * r * 2.8;
                    let dr = 2 + random() * 6;
                    ctx.beginPath(); ctx.arc(dcx, dcy, dr, 0, Math.PI * 2); ctx.fill();
                }
                ctx.fillStyle = accentColor;
            }
        } else if (pat === 'apex_gamer') {
            ctx.fillStyle = accentColor;
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(130, 0); ctx.lineTo(50, 512); ctx.lineTo(0, 512); ctx.closePath(); ctx.fill();
            ctx.beginPath(); ctx.moveTo(512, 0); ctx.lineTo(382, 0); ctx.lineTo(462, 512); ctx.lineTo(512, 512); ctx.closePath(); ctx.fill();

            ctx.fillStyle = tertiaryColor;
            ctx.beginPath(); ctx.moveTo(130, 0); ctx.lineTo(150, 0); ctx.lineTo(65, 512); ctx.lineTo(50, 512); ctx.closePath(); ctx.fill();
            ctx.beginPath(); ctx.moveTo(382, 0); ctx.lineTo(362, 0); ctx.lineTo(447, 512); ctx.lineTo(462, 512); ctx.closePath(); ctx.fill();

            ctx.fillStyle = accentColor;
            for (let i = 120; i < 420; i += 32) {
                let dist = Math.abs(i - 270) / 150;
                let alpha = 1.0 - dist;
                ctx.globalAlpha = Math.max(0, alpha);
                ctx.fillRect(206, i, 100, 10);
            }
            ctx.globalAlpha = 1.0;
        } else if (pat === 'vortex_swoosh') {
            ctx.fillStyle = accentColor;
            ctx.beginPath();
            ctx.moveTo(0, 160); ctx.bezierCurveTo(140, 190, 190, 360, 0, 460); ctx.lineTo(0, 512); ctx.lineTo(140, 512);
            ctx.bezierCurveTo(240, 390, 190, 210, 0, 160); ctx.closePath(); ctx.fill();

            ctx.fillStyle = tertiaryColor;
            ctx.beginPath();
            ctx.moveTo(512, 160); ctx.bezierCurveTo(372, 190, 322, 360, 512, 460); ctx.lineTo(512, 512); ctx.lineTo(372, 512);
            ctx.bezierCurveTo(272, 390, 322, 210, 512, 160); ctx.closePath(); ctx.fill();
        } else if (pat === 'carbon_scratch') {
            seed = 45;
            ctx.strokeStyle = accentColor; ctx.lineWidth = 4;
            for (let i = 0; i < 70; i++) {
                let x = random() * 512, y = random() * 512, len = 20 + random() * 25;
                ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y + len * 0.45); ctx.stroke();
            }
            ctx.strokeStyle = tertiaryColor; ctx.lineWidth = 2;
            for (let i = 0; i < 45; i++) {
                let x = random() * 512, y = random() * 512, len = 15 + random() * 20;
                ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y + len * 0.45); ctx.stroke();
            }
        } else if (pat === 'digi_camo' || pat === 'camo') {
            seed = 80;
            const choices = [accentColor, tertiaryColor, baseColor];
            for (let i = 0; i < 220; i++) {
                let x = Math.floor(random() * 16) * 32, y = Math.floor(random() * 16) * 32;
                let w = (1 + Math.floor(random() * 2)) * 32, h = (1 + Math.floor(random() * 2)) * 32;
                ctx.fillStyle = choices[Math.floor(random() * choices.length)];
                ctx.globalAlpha = 0.35 + random() * 0.4;
                ctx.fillRect(x, y, w, h);
            }
            ctx.globalAlpha = 1.0;
        } else if (pat === 'hoops') {
            ctx.fillStyle = accentColor;
            for (let i = 0; i < 512; i += 64) ctx.fillRect(0, i, 512, 28);
        } else if (pat === 'retro_halftone') {
            ctx.fillStyle = accentColor;
            for (let y = 15; y < 512; y += 28) {
                let r = Math.max(0.5, (1.0 - y / 512) * 13);
                for (let x = 15; x < 512; x += 28) {
                    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
                }
            }
            ctx.fillStyle = tertiaryColor;
            for (let y = 497; y > 0; y -= 28) {
                let r = Math.max(0.5, (y / 512) * 11);
                for (let x = 29; x < 512; x += 28) {
                    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
                }
            }
        } else if (pat === 'cyber_grid') {
            ctx.strokeStyle = accentColor; ctx.lineWidth = 1.5;
            for (let x = 32; x < 512; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke(); }
            for (let y = 32; y < 512; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }

            seed = 120; ctx.fillStyle = tertiaryColor;
            for (let i = 0; i < 18; i++) {
                let bx = Math.floor(random() * 8) * 64 + 10, by = Math.floor(random() * 8) * 64 + 10;
                ctx.globalAlpha = 0.2 + random() * 0.5;
                ctx.fillRect(bx, by, 44, 44);
            }
            ctx.globalAlpha = 1.0;
        } else if (pat === 'tidal_wave') {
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
        } else if (pat.startsWith('param_')) {
            const parts = pat.split('_');
            const style = parts[1];
            if (style === 'stripes') {
                const width = parseInt(parts[2], 10) || 16;
                const angle = parseInt(parts[3], 10) || 0;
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
            } else if (style === 'grid') {
                const size = parseInt(parts[2], 10) || 32;
                const weight = parseInt(parts[3], 10) || 2;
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
            } else if (style === 'dots') {
                const radius = parseInt(parts[2], 10) || 4;
                const spacing = parseInt(parts[3], 10) || 32;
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
            } else if (style === 'chevrons') {
                const spacing = parseInt(parts[2], 10) || 40;
                const weight = parseInt(parts[3], 10) || 4;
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
            } else if (style === 'waves') {
                const freq = parseInt(parts[2], 10) || 20;
                const amp = parseInt(parts[3], 10) || 20;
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
            } else if (style === 'diamonds') {
                const size = parseInt(parts[2], 10) || 32;
                const weight = parseInt(parts[3], 10) || 2;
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
            } else if (style === 'hex') {
                const size = parseInt(parts[2], 10) || 32;
                const weight = parseInt(parts[3], 10) || 2;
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
            } else if (style === 'stars') {
                const count = parseInt(parts[2], 10) || 25;
                const size = parseInt(parts[3], 10) || 24;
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
            } else if (style === 'rings') {
                const count = parseInt(parts[2], 10) || 25;
                const size = parseInt(parts[3], 10) || 24;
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

    function drawRawDesign(ctx, options, isBack = false) {
        const {
            number = '23', baseColor = '#4F46E5', accentColor = '#7C3AED', tertiaryColor = '#ffffff',
            pattern = 'none', logo = 'none', font = 'athletic', sponsorText = '',
            frontNumberSize = 140, backNumberSize = 140, outlineWeight = 8, customFont = '',
            logoX = 256, logoY = 150, sponsorX = 256, sponsorY = 220,
            numberX = 256, numberY = 340, teamX = 256, teamY = 90, logoSize = 60,
            frontText = 'TEAM', showFrontText = true, showFrontNumber = true, showSponsor = false,
            backNameX = 256, backNameY = 380, backNumberX = 256, backNumberY = 290,
            backName = 'PLAYER', showBackText = true, showBackNumber = true
        } = options;

        ctx.fillStyle = baseColor;
        ctx.fillRect(0, 0, 512, 512);

        drawPattern(ctx, pattern, baseColor, accentColor, tertiaryColor);

        if (!isBack) {
            if (logo && logo !== 'none') {
                drawLogo(ctx, logo, logoX, logoY, logoSize, tertiaryColor, accentColor);
            }
            if (showSponsor && sponsorText && sponsorText !== 'None') {
                ctx.fillStyle = '#ffffff'; ctx.strokeStyle = tertiaryColor;
                ctx.lineWidth = Math.max(1, Math.round(outlineWeight * 0.5));
                ctx.font = getFontString('sponsor', font, customFont);
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.strokeText(sponsorText.toUpperCase(), sponsorX, sponsorY);
                ctx.fillText(sponsorText.toUpperCase(), sponsorX, sponsorY);
            }
            if (showFrontNumber && number) {
                ctx.fillStyle = '#ffffff'; ctx.strokeStyle = tertiaryColor;
                ctx.lineWidth = outlineWeight;
                ctx.font = getFontString('number', font, customFont, frontNumberSize);
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 10;
                ctx.strokeText(number, numberX, numberY);
                ctx.shadowBlur = 0; ctx.fillText(number, numberX, numberY);
            }
            if (showFrontText && frontText && frontText !== 'None') {
                ctx.fillStyle = '#ffffff'; ctx.strokeStyle = tertiaryColor;
                ctx.lineWidth = Math.max(1, Math.round(outlineWeight * 0.5));
                ctx.font = getFontString('team', font, customFont);
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.strokeText(frontText.toUpperCase(), teamX, teamY);
                ctx.fillText(frontText.toUpperCase(), teamX, teamY);
            }
        } else {
            if (showBackText && backName && backName !== 'None') {
                const nameFont = getFontString('name', font, customFont);
                drawArchedText(ctx, backName.toUpperCase(), backNameX, backNameY, 260, Math.PI * 1.5, nameFont, '#ffffff', tertiaryColor);
            }
            if (showBackNumber && number) {
                ctx.fillStyle = '#ffffff'; ctx.strokeStyle = tertiaryColor;
                ctx.lineWidth = outlineWeight + 2;
                ctx.font = getFontString('number_back', font, customFont, backNumberSize);
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 12;
                ctx.strokeText(number, backNumberX, backNumberY);
                ctx.shadowBlur = 0; ctx.fillText(number, backNumberX, backNumberY);
            }
        }
    }

    function drawRawShortsDesign(ctx, options, isBack = false) {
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

        // Base shorts background
        ctx.fillStyle = baseColor;
        ctx.fillRect(0, 0, 512, 512);

        // Pattern
        if (pattern === 'panel') {
            ctx.fillStyle = accentColor;
            ctx.fillRect(0, 0, 146, 512);
            ctx.fillRect(366, 0, 146, 512);
            ctx.fillStyle = tertiaryColor;
            ctx.fillRect(146, 0, 12, 512);
            ctx.fillRect(354, 0, 12, 512);
        } else {
            drawPattern(ctx, pattern, baseColor, accentColor, tertiaryColor);
        }

        // Elastic Waistband (Y = 0..108, matching 2D waist contour & 3D top rim)
        ctx.fillStyle = accentColor;
        ctx.fillRect(0, 0, 512, 108);
        ctx.fillStyle = tertiaryColor;
        ctx.fillRect(0, 96, 512, 8);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
        for (let x = 0; x < 512; x += 8) {
            ctx.fillRect(x, 0, 1.5, 108);
        }

        ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(0, 108);
        ctx.lineTo(512, 108);
        ctx.stroke();

        // Leg Opening Hem Trim (Y = 436..512, matching 2D hem contour & 3D bottom rim)
        ctx.fillStyle = accentColor;
        ctx.fillRect(0, 442, 248, 70);
        ctx.fillStyle = tertiaryColor;
        ctx.fillRect(0, 436, 248, 6);

        ctx.fillStyle = accentColor;
        ctx.fillRect(264, 442, 248, 70);
        ctx.fillStyle = tertiaryColor;
        ctx.fillRect(264, 436, 248, 6);

        // Leg details (Logo, Player Number, Wordmark)
        if (!isBack) {
            if (showShortsLogo && logo !== 'none') {
                drawLogo(ctx, logo, shortsLogoX, shortsLogoY, shortsLogoSize, tertiaryColor, accentColor);
            }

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
        }
    }

    function renderJersey2D(targetCanvas, options, isBack = false) {
        if (!targetCanvas) return;
        const ctx = targetCanvas.getContext('2d');
        const width = targetCanvas.width;
        const height = targetCanvas.height;

        ctx.clearRect(0, 0, width, height);

        const isTshirt = options && (options.jerseyType === 'tshirt' || options.jerseyType === 't-shirt' || options.jerseyType === 't shirt');
        const isFemale = options && (options.isFemale || options.gender === 'female');

        const designCanvas = document.createElement('canvas');
        designCanvas.width = 512;
        designCanvas.height = 512;
        const designCtx = designCanvas.getContext('2d');

        drawRawDesign(designCtx, options, isBack);

        ctx.save();
        const scaleFactor = width / 512;
        const offsetX = (width - 512 * scaleFactor) / 2;
        const offsetY = (height - 512 * scaleFactor) / 2;
        ctx.translate(offsetX, offsetY);
        ctx.scale(scaleFactor, scaleFactor);

        if (isTshirt) {
            if (isFemale) pathFemaleTshirt(ctx, isBack);
            else pathTshirt(ctx, isBack);
        } else {
            if (isFemale) pathFemaleJersey(ctx, isBack);
            else pathJersey(ctx, isBack);
        }
        ctx.clip();

        ctx.drawImage(designCanvas, 0, 0, 512, 512);

        ctx.globalCompositeOperation = 'multiply';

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

            const neckY = isBack ? (isFemale ? 40 : 38) : (isFemale ? 80 : 75);
            const neckShadowGrad = ctx.createRadialGradient(256, neckY, 0, 256, neckY, 110);
            neckShadowGrad.addColorStop(0, 'rgba(0,0,0,0.25)');
            neckShadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = neckShadowGrad;
            ctx.fillRect(0, 0, 512, 512);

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

            const neckY = isBack ? (isFemale ? 54 : 52) : (isFemale ? 86 : 82);
            const neckShadowGrad = ctx.createRadialGradient(256, neckY, 0, 256, neckY, 120);
            neckShadowGrad.addColorStop(0, 'rgba(0,0,0,0.25)');
            neckShadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = neckShadowGrad;
            ctx.fillRect(0, 0, 512, 512);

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

        // Seams and stitches matching 2D Studio
        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.scale(scaleFactor, scaleFactor);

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
                ctx.beginPath();
                ctx.moveTo(128, 206);
                ctx.bezierCurveTo(134, 275, 146, 340, 146, 365);
                ctx.bezierCurveTo(146, 395, 140, 445, 138, 486);
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(384, 206);
                ctx.bezierCurveTo(378, 275, 366, 340, 366, 365);
                ctx.bezierCurveTo(366, 395, 372, 445, 374, 486);
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(48, 180);
                ctx.quadraticCurveTo(90, 195, 128, 206);
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(464, 180);
                ctx.quadraticCurveTo(422, 195, 384, 206);
                ctx.stroke();

                drawNeedleStitches(36, 100, 49, 175);
                drawNeedleStitches(476, 100, 463, 175);
                drawNeedleStitches(120, 34, 185, 36);
                drawNeedleStitches(392, 34, 327, 36);

                ctx.save();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
                ctx.lineWidth = 1.2;
                ctx.setLineDash([2, 4]);
                ctx.beginPath();
                ctx.moveTo(140, 474);
                ctx.quadraticCurveTo(256, 482, 372, 474);
                ctx.stroke();
                ctx.restore();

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
                ctx.beginPath(); ctx.moveTo(123, 210); ctx.lineTo(145, 486); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(389, 210); ctx.lineTo(367, 486); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(31, 185); ctx.quadraticCurveTo(80, 200, 123, 210); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(481, 185); ctx.quadraticCurveTo(432, 200, 389, 210); ctx.stroke();

                drawNeedleStitches(19, 95, 33, 180);
                drawNeedleStitches(493, 95, 479, 180);
                drawNeedleStitches(112, 30, 185, 34);
                drawNeedleStitches(400, 30, 327, 34);

                ctx.save();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
                ctx.lineWidth = 1.2;
                ctx.setLineDash([2, 4]);
                ctx.beginPath();
                ctx.moveTo(147, 474);
                ctx.quadraticCurveTo(256, 482, 365, 474);
                ctx.stroke();
                ctx.restore();

                if (!isBack) {
                    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
                    ctx.beginPath();
                    ctx.moveTo(185, 34);
                    ctx.quadraticCurveTo(256, 54, 327, 34);
                    ctx.quadraticCurveTo(256, 26, 185, 34);
                    ctx.closePath();
                    ctx.fill();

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
                ctx.beginPath();
                ctx.moveTo(84, 192);
                ctx.bezierCurveTo(90, 260, 106, 310, 106, 350);
                ctx.bezierCurveTo(106, 390, 98, 435, 94, 468);
                ctx.stroke();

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
                ctx.beginPath(); ctx.moveTo(66, 185); ctx.lineTo(76, 468); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(446, 185); ctx.lineTo(436, 468); ctx.stroke();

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

    function renderShorts2D(targetCanvas, options, isBack = false) {
        if (!targetCanvas) return;
        const ctx = targetCanvas.getContext('2d');
        const width = targetCanvas.width;
        const height = targetCanvas.height;
        ctx.clearRect(0, 0, width, height);

        const designCanvas = document.createElement('canvas');
        designCanvas.width = 512;
        designCanvas.height = 512;
        const designCtx = designCanvas.getContext('2d');
        drawRawShortsDesign(designCtx, options, isBack);

        ctx.save();
        const scaleFactor = width / 512;
        const offsetX = (width - 512 * scaleFactor) / 2;
        const offsetY = (height - 512 * scaleFactor) / 2;
        ctx.translate(offsetX, offsetY);
        ctx.scale(scaleFactor, scaleFactor);

        const isFemale = options && (options.isFemale || options.gender === 'female');
        if (isFemale) {
            pathFemaleShorts(ctx, isBack);
        } else {
            pathShorts(ctx, isBack);
        }
        ctx.clip();

        ctx.drawImage(designCanvas, 0, 0, 512, 512);

        ctx.globalCompositeOperation = 'multiply';
        const flankGrad = ctx.createLinearGradient(0, 0, 512, 0);
        flankGrad.addColorStop(0, 'rgba(0, 0, 0, 0.32)');
        flankGrad.addColorStop(0.2, 'rgba(0, 0, 0, 0.05)');
        flankGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
        flankGrad.addColorStop(0.8, 'rgba(0, 0, 0, 0.05)');
        flankGrad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
        ctx.fillStyle = flankGrad;
        ctx.fillRect(0, 0, 512, 512);

        const groinGrad = ctx.createRadialGradient(256, 305, 5, 256, 320, 110);
        groinGrad.addColorStop(0, 'rgba(0, 0, 0, 0.40)');
        groinGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = groinGrad;
        ctx.fillRect(0, 0, 512, 512);

        drawEmbossedFold(ctx, 160, 240, 200, 265, 240, 250, 0.16, 0.08);
        drawEmbossedFold(ctx, 352, 240, 312, 265, 272, 250, 0.16, 0.08);
        drawEmbossedFold(ctx, 150, 350, 190, 375, 230, 360, 0.14, 0.07);
        drawEmbossedFold(ctx, 362, 350, 322, 375, 282, 360, 0.14, 0.07);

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

        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.scale(scaleFactor, scaleFactor);
        drawShortsStitches(ctx, isFemale, isBack);
        ctx.restore();
    }

    function renderUniform2D(targetCanvas, options, isBack = false) {
        if (!targetCanvas) return;
        const ctx = targetCanvas.getContext('2d');
        const width = targetCanvas.width;
        const height = targetCanvas.height;
        ctx.clearRect(0, 0, width, height);

        const uniformCanvas = document.createElement('canvas');
        uniformCanvas.width = 512;
        uniformCanvas.height = 512;
        const uCtx = uniformCanvas.getContext('2d');

        // 1. Draw Jersey
        const jerseyCanvas = document.createElement('canvas');
        jerseyCanvas.width = 512;
        jerseyCanvas.height = 512;
        renderJersey2D(jerseyCanvas, options, isBack);

        // 2. Draw Shorts
        const shortsCanvas = document.createElement('canvas');
        shortsCanvas.width = 512;
        shortsCanvas.height = 512;
        renderShorts2D(shortsCanvas, options, isBack);

        // 3. Composite both on uniformCanvas
        const scale = 0.58;
        const offsetX = (512 - 512 * scale) / 2;
        const jOffsetY = 8;
        const sOffsetY = 210;

        uCtx.drawImage(jerseyCanvas, offsetX, jOffsetY, 512 * scale, 512 * scale);
        uCtx.drawImage(shortsCanvas, offsetX, sOffsetY, 512 * scale, 512 * scale);

        ctx.save();
        const scaleFactor = width / 512;
        const cOffsetX = (width - 512 * scaleFactor) / 2;
        const cOffsetY = (height - 512 * scaleFactor) / 2;
        ctx.translate(cOffsetX, cOffsetY);
        ctx.scale(scaleFactor, scaleFactor);
        ctx.drawImage(uniformCanvas, 0, 0, 512, 512);
        ctx.restore();
    }

    function renderView2D(targetCanvas, options, isBack = false, piece = 'full') {
        if (piece === 'jersey') {
            renderJersey2D(targetCanvas, options, isBack);
        } else if (piece === 'shorts') {
            renderShorts2D(targetCanvas, options, isBack);
        } else {
            renderUniform2D(targetCanvas, options, isBack);
        }
    }

    function renderOrderPreviewCardHTML(order, prefix = 'ord') {
        const specs = parseOrderNotes(order.notes, order);
        ordersCache[order.id] = order;
        const orderedPiece = specs.piece || 'full';
        const pieceKey = `${prefix}-${order.id}`;

        // Lock to ordered piece if shorts or jersey
        if (orderedPiece === 'shorts') {
            ordersPieceCache[pieceKey] = 'shorts';
        } else if (orderedPiece === 'jersey') {
            ordersPieceCache[pieceKey] = 'jersey';
        } else if (!ordersPieceCache[pieceKey]) {
            ordersPieceCache[pieceKey] = 'full';
        }
        const currentPiece = ordersPieceCache[pieceKey];

        let pieceSelectorHTML = '';
        if (orderedPiece === 'shorts') {
            pieceSelectorHTML = `
                <div class="flex items-center gap-1.5 bg-indigo-950/80 border border-indigo-500/40 rounded-xl px-3 py-1 shadow-inner">
                    <span class="text-sm">🩳</span>
                    <span class="text-xs font-black text-indigo-300 uppercase tracking-wider">Shorts Only</span>
                </div>
            `;
        } else if (orderedPiece === 'jersey') {
            pieceSelectorHTML = `
                <div class="flex items-center gap-1.5 bg-indigo-950/80 border border-indigo-500/40 rounded-xl px-3 py-1 shadow-inner">
                    <span class="text-sm">🎽</span>
                    <span class="text-xs font-black text-indigo-300 uppercase tracking-wider">Jersey Only</span>
                </div>
            `;
        } else {
            pieceSelectorHTML = `
                <div id="piece-selector-${prefix}-${order.id}" class="flex items-center bg-slate-900 rounded-xl p-0.5 border border-slate-800 text-[11px] font-bold">
                    <button type="button" onclick="OrderPreview.switchPiece('${order.id}', 'full', '${prefix}')" id="btn-piece-full-${prefix}-${order.id}" class="px-2.5 py-1 rounded-lg ${currentPiece === 'full' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'} transition cursor-pointer">Full Kit</button>
                    <button type="button" onclick="OrderPreview.switchPiece('${order.id}', 'jersey', '${prefix}')" id="btn-piece-jersey-${prefix}-${order.id}" class="px-2.5 py-1 rounded-lg ${currentPiece === 'jersey' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'} transition cursor-pointer">Jersey</button>
                    <button type="button" onclick="OrderPreview.switchPiece('${order.id}', 'shorts', '${prefix}')" id="btn-piece-shorts-${prefix}-${order.id}" class="px-2.5 py-1 rounded-lg ${currentPiece === 'shorts' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'} transition cursor-pointer">Shorts</button>
                </div>
            `;
        }

        const showJerseySpecs = orderedPiece !== 'shorts';
        const showShortsSpecs = orderedPiece !== 'jersey';

        const jerseySpecsHTML = showJerseySpecs ? `
                <!-- Jersey Print & Placement Customization -->
                <div class="bg-slate-800/40 p-3 rounded-xl border border-slate-700/50 space-y-2 text-xs">
                    <p class="text-[10px] font-black uppercase text-indigo-400 tracking-wider">🎽 Jersey Print &amp; Placement Customization</p>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                            <span class="text-slate-400 text-[11px]">Front Text:</span>
                            <p class="font-bold text-white">${specs.showFrontText && specs.frontText ? `"${specs.frontText}" <span class="text-emerald-400 text-[10px]">(Show)</span>` : '<span class="text-slate-500">None</span>'}</p>
                        </div>
                        <div>
                            <span class="text-slate-400 text-[11px]">Back Name:</span>
                            <p class="font-bold text-white">${specs.showBackText && specs.backName ? `"${specs.backName}" <span class="text-emerald-400 text-[10px]">(Show)</span>` : '<span class="text-slate-500">None</span>'}</p>
                        </div>
                        <div>
                            <span class="text-slate-400 text-[11px]">Player Number:</span>
                            <p class="font-bold text-white">#${specs.number || '00'} <span class="text-slate-400 text-[10px]">(F:${specs.showFrontNumber ? 'Yes' : 'No'}, B:${specs.showBackNumber ? 'Yes' : 'No'})</span></p>
                        </div>
                        <div>
                            <span class="text-slate-400 text-[11px]">Sponsor / Logo:</span>
                            <p class="font-bold text-white">${specs.showSponsor && specs.sponsorText && specs.sponsorText !== 'None' ? `"${specs.sponsorText}"` : 'Sponsor: None'} · <span class="capitalize">${specs.logo && specs.logo !== 'none' ? specs.logo : 'No Logo'}</span></p>
                        </div>
                    </div>
                </div>
        ` : '';

        const shortsSpecsHTML = showShortsSpecs ? `
                <!-- Shorts & Leg Customization -->
                <div class="bg-slate-800/40 p-3 rounded-xl border border-slate-700/50 space-y-2 text-xs">
                    <p class="text-[10px] font-black uppercase text-indigo-400 tracking-wider">🩳 Shorts &amp; Leg Customization</p>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                            <span class="text-slate-400 text-[11px]">Shorts Colors:</span>
                            <p class="font-bold text-white">${specs.matchJerseyColors !== false ? '<span class="text-emerald-400">Matching Jersey Kit</span>' : `Custom (${specs.shortsBaseColor || specs.baseColor})`}</p>
                        </div>
                        <div>
                            <span class="text-slate-400 text-[11px]">Leg Crest Badge:</span>
                            <p class="font-bold text-white">${specs.showShortsLogo !== false && specs.logo !== 'none' ? `<span class="capitalize">${specs.logo}</span> <span class="text-indigo-400 text-[10px]">(${specs.shortsLogoSize || 46}px)</span>` : '<span class="text-slate-500">None</span>'}</p>
                        </div>
                        <div>
                            <span class="text-slate-400 text-[11px]">Leg Player Number:</span>
                            <p class="font-bold text-white">${specs.showShortsNumber !== false ? `#${specs.number || '00'} <span class="text-indigo-400 text-[10px]">(${specs.shortsNumberSize || 54}px)</span>` : '<span class="text-slate-500">None</span>'}</p>
                        </div>
                        <div>
                            <span class="text-slate-400 text-[11px]">Shorts Wordmark / Text:</span>
                            <p class="font-bold text-white">${specs.showShortsText && specs.shortsText ? `"${specs.shortsText}" <span class="text-indigo-400 text-[10px]">(${specs.shortsTextSize || 32}px)</span>` : '<span class="text-slate-500">None</span>'}</p>
                        </div>
                    </div>
                </div>
        ` : '';

        let coordsHTML = '';
        if (orderedPiece === 'shorts') {
            coordsHTML = `
                <span><strong class="text-indigo-300">Shorts-Num:</strong> (${specs.shortsNumberX ?? 127}, ${specs.shortsNumberY ?? 385})</span>
                <span><strong class="text-indigo-300">Shorts-Logo:</strong> (${specs.shortsLogoX ?? 385}, ${specs.shortsLogoY ?? 385})</span>
                ${specs.showShortsText && specs.shortsText ? `<span><strong class="text-indigo-300">Shorts-Text:</strong> (${specs.shortsTextX ?? 385}, ${specs.shortsTextY ?? 320})</span>` : ''}
            `;
        } else if (orderedPiece === 'jersey') {
            coordsHTML = `
                <span><strong class="text-slate-300">Num Size:</strong> F-${specs.frontNumberSize}px / B-${specs.backNumberSize}px</span>
                <span><strong class="text-slate-300">Outline:</strong> ${specs.outlineWeight}px</span>
                <span><strong class="text-slate-300">F-Team:</strong> (${specs.teamX}, ${specs.teamY})</span>
                <span><strong class="text-slate-300">F-Logo:</strong> (${specs.logoX}, ${specs.logoY})</span>
                <span><strong class="text-slate-300">F-Sponsor:</strong> (${specs.sponsorX}, ${specs.sponsorY})</span>
                <span><strong class="text-slate-300">F-Num:</strong> (${specs.numberX}, ${specs.numberY})</span>
                <span><strong class="text-slate-300">B-Name:</strong> (${specs.backNameX}, ${specs.backNameY})</span>
                <span><strong class="text-slate-300">B-Num:</strong> (${specs.backNumberX}, ${specs.backNumberY})</span>
            `;
        } else {
            coordsHTML = `
                <span><strong class="text-slate-300">Num Size:</strong> F-${specs.frontNumberSize}px / B-${specs.backNumberSize}px</span>
                <span><strong class="text-slate-300">Outline:</strong> ${specs.outlineWeight}px</span>
                <span><strong class="text-slate-300">F-Team:</strong> (${specs.teamX}, ${specs.teamY})</span>
                <span><strong class="text-slate-300">F-Logo:</strong> (${specs.logoX}, ${specs.logoY})</span>
                <span><strong class="text-slate-300">F-Sponsor:</strong> (${specs.sponsorX}, ${specs.sponsorY})</span>
                <span><strong class="text-slate-300">F-Num:</strong> (${specs.numberX}, ${specs.numberY})</span>
                <span><strong class="text-slate-300">B-Name:</strong> (${specs.backNameX}, ${specs.backNameY})</span>
                <span><strong class="text-slate-300">B-Num:</strong> (${specs.backNumberX}, ${specs.backNumberY})</span>
                <span><strong class="text-indigo-300">Shorts-Num:</strong> (${specs.shortsNumberX ?? 127}, ${specs.shortsNumberY ?? 385})</span>
                <span><strong class="text-indigo-300">Shorts-Logo:</strong> (${specs.shortsLogoX ?? 385}, ${specs.shortsLogoY ?? 385})</span>
                ${specs.showShortsText && specs.shortsText ? `<span><strong class="text-indigo-300">Shorts-Text:</strong> (${specs.shortsTextX ?? 385}, ${specs.shortsTextY ?? 320})</span>` : ''}
            `;
        }

        return `
        <div class="order-preview-card bg-[#070b14] border border-slate-800 rounded-3xl p-5 shadow-2xl my-2 text-white font-sans">
            <!-- Section Header -->
            <div class="flex items-center justify-between border-b border-slate-800/80 pb-3 mb-4 flex-wrap gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-xs px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-400 font-bold border border-indigo-500/30">🎨 Selected Design</span>
                    <span class="text-xs text-slate-400 font-medium">Visual Preview &amp; Specifications</span>
                    ${specs.isFemale
                        ? '<span class="text-xs px-2.5 py-1 rounded-full bg-pink-500/20 text-pink-300 font-bold border border-pink-500/40 flex items-center gap-1 shadow-sm shadow-pink-500/20">👩 Women\'s Fit</span>'
                        : '<span class="text-xs px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 font-bold border border-indigo-500/40 flex items-center gap-1 shadow-sm shadow-indigo-500/20">👨 Men\'s Fit</span>'}
                </div>
                <div class="flex items-center gap-2">
                    <!-- Piece Indicator / Selector -->
                    ${pieceSelectorHTML}

                    <button onclick="OrderPreview.toggleSpecs('specs-body-${prefix}-${order.id}', this)" class="text-xs font-bold text-indigo-400 hover:text-indigo-300 transition flex items-center gap-1 bg-slate-900/80 px-2.5 py-1 rounded-xl border border-slate-800 cursor-pointer">
                        <span>Hide Specs</span> ⚙️
                    </button>
                </div>
            </div>

            <!-- Front View & Back View Canvas Container -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <!-- FRONT VIEW -->
                <div class="bg-[#030712] rounded-2xl border border-slate-800/80 p-4 flex flex-col items-center justify-center relative">
                    <div class="flex items-center justify-between w-full mb-3 px-1">
                        <p class="text-[10px] font-black tracking-widest text-slate-400 uppercase">FRONT VIEW</p>
                        <span id="${prefix}-lbl-piece-front-${order.id}" class="text-[9px] font-bold px-2 py-0.5 rounded-full ${specs.isFemale ? 'bg-pink-500/10 text-pink-400 border border-pink-500/30' : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20'} uppercase tracking-wider">${currentPiece === 'full' ? 'Full Kit' : (currentPiece === 'jersey' ? 'Jersey Only' : 'Shorts Only')} · ${specs.isFemale ? "Women's" : "Men's"}</span>
                    </div>
                    <div class="relative w-full aspect-square max-w-[280px] flex items-center justify-center">
                        <canvas id="${prefix}-canvas-front-${order.id}" width="320" height="320" class="w-full h-full object-contain rounded-xl drop-shadow-2xl"></canvas>
                    </div>
                </div>

                <!-- BACK VIEW -->
                <div class="bg-[#030712] rounded-2xl border border-slate-800/80 p-4 flex flex-col items-center justify-center relative">
                    <div class="flex items-center justify-between w-full mb-3 px-1">
                        <p class="text-[10px] font-black tracking-widest text-slate-400 uppercase">BACK VIEW</p>
                        <span id="${prefix}-lbl-piece-back-${order.id}" class="text-[9px] font-bold px-2 py-0.5 rounded-full ${specs.isFemale ? 'bg-pink-500/10 text-pink-400 border border-pink-500/30' : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20'} uppercase tracking-wider">${currentPiece === 'full' ? 'Full Kit' : (currentPiece === 'jersey' ? 'Jersey Only' : 'Shorts Only')} · ${specs.isFemale ? "Women's" : "Men's"}</span>
                    </div>
                    <div class="relative w-full aspect-square max-w-[280px] flex items-center justify-center">
                        <canvas id="${prefix}-canvas-back-${order.id}" width="320" height="320" class="w-full h-full object-contain rounded-xl drop-shadow-2xl"></canvas>
                    </div>
                </div>
            </div>

            <!-- Human Readable Design Specs Grid -->
            <div id="specs-body-${prefix}-${order.id}" class="bg-slate-900/90 rounded-2xl border border-slate-800 p-4 space-y-3">
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div class="bg-slate-800/50 p-2.5 rounded-xl border border-slate-700/50">
                        <p class="text-[10px] text-slate-400 font-bold uppercase">Model Fit / Cut</p>
                        <p class="font-bold text-white mt-0.5 flex items-center gap-1.5">
                            <span class="w-2 h-2 rounded-full ${specs.isFemale ? 'bg-pink-400' : 'bg-indigo-400'}"></span>
                            <span class="${specs.isFemale ? 'text-pink-300' : 'text-indigo-300'}">${specs.isFemale ? "Women's Fit" : "Men's Fit"}</span>
                        </p>
                    </div>

                    <div class="bg-slate-800/50 p-2.5 rounded-xl border border-slate-700/50">
                        <p class="text-[10px] text-slate-400 font-bold uppercase">Size &amp; Finish</p>
                        <p class="font-bold text-white mt-0.5"><span class="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[11px] font-black">${specs.size}</span> · <span class="capitalize text-slate-300">${specs.finish}</span></p>
                        <p class="text-[10px] text-indigo-300 font-semibold mt-0.5">Fabric: ${specs.fabricType || 'Dri-FIT'}</p>
                    </div>

                    <div class="bg-slate-800/50 p-2.5 rounded-xl border border-slate-700/50">
                        <p class="text-[10px] text-slate-400 font-bold uppercase">Pattern &amp; Style</p>
                        <p class="font-bold text-white capitalize mt-0.5">${specs.pattern || 'None'}</p>
                        <p class="text-[10px] text-slate-400 font-medium capitalize">Font: ${specs.font || 'athletic'}${specs.customFont && specs.customFont !== 'None' ? ' (' + specs.customFont + ')' : ''}</p>
                    </div>

                    <div class="bg-slate-800/50 p-2.5 rounded-xl border border-slate-700/50 col-span-2 sm:col-span-1">
                        <p class="text-[10px] text-slate-400 font-bold uppercase">Color Palette DNA</p>
                        <div class="flex items-center gap-1.5 mt-1 flex-wrap">
                            <div class="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800" title="Base Color">
                                <span class="w-3 h-3 rounded-md border border-white/20" style="background:${specs.baseColor}"></span>
                                <span class="text-[10px] font-mono text-slate-300">${specs.baseColor}</span>
                            </div>
                            <div class="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800" title="Accent Color">
                                <span class="w-3 h-3 rounded-md border border-white/20" style="background:${specs.accentColor}"></span>
                                <span class="text-[10px] font-mono text-slate-300">${specs.accentColor}</span>
                            </div>
                            <div class="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800" title="Tertiary Color">
                                <span class="w-3 h-3 rounded-md border border-white/20" style="background:${specs.tertiaryColor}"></span>
                                <span class="text-[10px] font-mono text-slate-300">${specs.tertiaryColor}</span>
                            </div>
                        </div>
                    </div>
                </div>

                ${jerseySpecsHTML}

                ${shortsSpecsHTML}

                <!-- Detailed Coordinates Bar -->
                <div class="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 text-[11px] text-slate-400 font-mono flex flex-wrap gap-y-1 gap-x-3">
                    ${coordsHTML}
                </div>

                ${specs.userNotes ? `
                <div class="bg-amber-500/10 border border-amber-500/30 p-2.5 rounded-xl text-xs">
                    <span class="text-amber-400 font-bold text-[10px] uppercase block">Customer Special Instructions:</span>
                    <p class="text-amber-200 mt-0.5">${specs.userNotes}</p>
                </div>
                ` : ''}
            </div>
        </div>
        `;
    }

    function initOrderCanvases(order, prefix = 'ord') {
        if (!order) return;
        ordersCache[order.id] = order;
        const specs = parseOrderNotes(order.notes, order);
        const pieceKey = `${prefix}-${order.id}`;
        if (!ordersPieceCache[pieceKey]) {
            ordersPieceCache[pieceKey] = specs.piece || 'full';
        }
        const currentPiece = ordersPieceCache[pieceKey];
        const frontCanvas = document.getElementById(`${prefix}-canvas-front-${order.id}`);
        const backCanvas = document.getElementById(`${prefix}-canvas-back-${order.id}`);

        const drawOrderViews = () => {
            const p = ordersPieceCache[pieceKey] || specs.piece || 'full';
            if (frontCanvas) renderView2D(frontCanvas, specs, false, p);
            if (backCanvas) renderView2D(backCanvas, specs, true, p);
        };
        drawOrderViews();
        ensureCustomFontLoaded(specs.customFont, drawOrderViews);
    }

    function switchPiece(orderId, piece, prefix = 'ord') {
        const order = ordersCache[orderId];
        if (!order) return;
        const specs = parseOrderNotes(order.notes, order);
        const orderedPiece = specs.piece || 'full';

        // Guard: Prevent switching to non-ordered pieces
        if (orderedPiece === 'shorts' && piece !== 'shorts') return;
        if (orderedPiece === 'jersey' && piece !== 'jersey') return;

        ordersPieceCache[`${prefix}-${orderId}`] = piece;

        const frontCanvas = document.getElementById(`${prefix}-canvas-front-${orderId}`);
        const backCanvas = document.getElementById(`${prefix}-canvas-back-${orderId}`);

        const drawSwitchedViews = () => {
            if (frontCanvas) renderView2D(frontCanvas, specs, false, piece);
            if (backCanvas) renderView2D(backCanvas, specs, true, piece);
        };
        drawSwitchedViews();
        ensureCustomFontLoaded(specs.customFont, drawSwitchedViews);

        // Update labels
        const pieceName = piece === 'full' ? 'Full Kit' : (piece === 'jersey' ? 'Jersey Only' : 'Shorts Only');
        const fitLabel = specs.isFemale ? "Women's" : "Men's";
        const lblFront = document.getElementById(`${prefix}-lbl-piece-front-${orderId}`);
        const lblBack = document.getElementById(`${prefix}-lbl-piece-back-${orderId}`);
        if (lblFront) lblFront.textContent = `${pieceName} · ${fitLabel}`;
        if (lblBack) lblBack.textContent = `${pieceName} · ${fitLabel}`;

        // Update button active styles
        ['full', 'jersey', 'shorts'].forEach(p => {
            const btn = document.getElementById(`btn-piece-${p}-${prefix}-${orderId}`);
            if (btn) {
                if (p === piece) {
                    btn.className = 'px-2.5 py-1 rounded-lg bg-indigo-600 text-white shadow transition cursor-pointer';
                } else {
                    btn.className = 'px-2.5 py-1 rounded-lg text-slate-400 hover:text-white transition cursor-pointer';
                }
            }
        });
    }

    function initAllCanvases(ordersArray = [], prefix = 'ord') {
        ordersArray.forEach(order => initOrderCanvases(order, prefix));
    }

    function initAllThumbs(ordersArray = [], prefix = 'thumb') {
        ordersArray.forEach(order => {
            if (!order) return;
            ordersCache[order.id] = order;
            const canvas = document.getElementById(`${prefix}-${order.id}`);
            if (canvas) {
                const specs = parseOrderNotes(order.notes, order);
                const thumbPiece = specs.piece || 'full';
                const drawThumb = () => renderView2D(canvas, specs, false, thumbPiece);
                drawThumb();
                ensureCustomFontLoaded(specs.customFont, drawThumb);
            }
        });
    }

    function toggleSpecs(elementId, btn) {
        const el = document.getElementById(elementId);
        if (!el) return;
        if (el.classList.contains('hidden')) {
            el.classList.remove('hidden');
            if (btn) btn.innerHTML = '<span>Hide Specs</span> ⚙️';
        } else {
            el.classList.add('hidden');
            if (btn) btn.innerHTML = '<span>Show Specs</span> ⚙️';
        }
    }

    return {
        parseNotes: parseOrderNotes,
        renderJersey2D: renderJersey2D,
        renderShorts2D: renderShorts2D,
        renderUniform2D: renderUniform2D,
        renderView2D: renderView2D,
        renderCardHTML: renderOrderPreviewCardHTML,
        initCanvases: initOrderCanvases,
        initAllCanvases: initAllCanvases,
        initAllThumbs: initAllThumbs,
        switchPiece: switchPiece,
        toggleSpecs: toggleSpecs
    };
})();
