/*
 * CameraCut AI - ExtendScript Host Engine for Adobe Illustrator (2019 - 2026+)
 * Reconstructed 1:1 from CameraCutAI (Shanghai CHIYAN / Skycut) plugin specification.
 * Compatible with ExtendScript (ES3) across Illustrator CC 2019 through 2026+ (v23 - v30+).
 */

(function () {
    var HPGL_SCALE = 14.1111; // 40 HPGL units/mm * 25.4 mm/in / 72 pt/in
    var FLATNESS_MM = 0.1;    // 0.1 mm curve flattening tolerance (matches CurvesToVectors)
    var MAX_SUBDIV_DEPTH = 12;

    function mm2pt(mm) {
        return (mm * 72.0) / 25.4;
    }

    function roundAway(v) {
        return v < 0 ? Math.ceil(v - 0.5) : Math.floor(v + 0.5);
    }

    function pad2(n) {
        n = Math.floor(n);
        if (n < 0) n = 0;
        return (n < 10 ? "0" : "") + n;
    }

    function startsWith(str, prefix) {
        if (!str || !prefix) return false;
        return str.length >= prefix.length && str.substring(0, prefix.length) === prefix;
    }

    function jsonEscape(s) {
        if (s === null || s === undefined) return "";
        s = String(s);
        var out = "";
        for (var i = 0; i < s.length; i++) {
            var ch = s.charAt(i);
            var code = s.charCodeAt(i);
            if (ch === "\\") out += "\\\\";
            else if (ch === "\"") out += "\\\"";
            else if (ch === "\r") out += "\\r";
            else if (ch === "\n") out += "\\n";
            else if (ch === "\t") out += "\\t";
            else if (code < 0x20) {
                var hex = code.toString(16);
                while (hex.length < 4) hex = "0" + hex;
                out += "\\u" + hex;
            } else {
                out += ch;
            }
        }
        return out;
    }

    function toJson(val) {
        if (val === null || val === undefined) return "null";
        var t = typeof val;
        if (t === "boolean") return val ? "true" : "false";
        if (t === "number") return isFinite(val) ? String(val) : "0";
        if (t === "string") return "\"" + jsonEscape(val) + "\"";
        if (val instanceof Array || Object.prototype.toString.call(val) === "[object Array]") {
            var arr = [];
            for (var i = 0; i < val.length; i++) {
                arr.push(toJson(val[i]));
            }
            return "[" + arr.join(",") + "]";
        }
        var parts = [];
        for (var k in val) {
            if (val.hasOwnProperty(k)) {
                parts.push("\"" + jsonEscape(k) + "\":" + toJson(val[k]));
            }
        }
        return "{" + parts.join(",") + "}";
    }

    function parseJson(str) {
        return eval("(" + str + ")");
    }

    function getSelectionArray(doc) {
        var sel = doc.selection;
        if (!sel || sel.typename === "TextRange" || typeof sel.length !== "number" || sel.length === 0) {
            return [];
        }
        return sel;
    }

    function createBlackColor(doc) {
        if (doc.documentColorSpace === DocumentColorSpace.CMYK) {
            var c = new CMYKColor();
            c.cyan = 100;
            c.magenta = 100;
            c.yellow = 100;
            c.black = 100;
            return c;
        }
        var r = new RGBColor();
        r.red = 0;
        r.green = 0;
        r.blue = 0;
        return r;
    }

    function getTargetLayer(doc) {
        var layer = doc.activeLayer;
        if (layer && layer.visible && !layer.locked) {
            return layer;
        }
        for (var i = 0; i < doc.layers.length; i++) {
            if (doc.layers[i].visible && !doc.layers[i].locked) {
                return doc.layers[i];
            }
        }
        var created = doc.layers.add();
        created.name = "CameraCut Marks";
        return created;
    }

    function addStrokedPath(parentGroup, pts, closed, strokeWidth, blackColor) {
        var p = parentGroup.pathItems.add();
        p.setEntirePath(pts);
        p.closed = closed;
        p.filled = false;
        p.stroked = true;
        p.strokeColor = blackColor;
        p.strokeWidth = strokeWidth;
        return p;
    }

    function addFilledRect(parentGroup, x, yBottom, size, blackColor) {
        var p = parentGroup.pathItems.rectangle(yBottom + size, x, size, size);
        p.filled = true;
        p.fillColor = blackColor;
        p.stroked = false;
        return p;
    }

    function getActiveArtboardRect(doc) {
        var idx = doc.artboards.getActiveArtboardIndex();
        return doc.artboards[idx].artboardRect; // [left, top, right, bottom]
    }

    // -------------------------------------------------------------------------
    // Document & Selection inspection
    // -------------------------------------------------------------------------

    function collectSelectionInfo(item, state) {
        if (!item) return;
        var nm = "";
        try { nm = item.name || ""; } catch (e) {}

        if (startsWith(nm, "Cut Worker Mark")) {
            state.foundLegacyMark = true;
        }
        if (startsWith(nm, "CamCut RegMark Mark")) {
            state.markCount++;
            state.markName = nm;
        }

        if (item.typename === "GroupItem") {
            for (var i = 0; i < item.pageItems.length; i++) {
                collectSelectionInfo(item.pageItems[i], state);
            }
            return;
        }

        // Leaf art (PathItem, CompoundPathItem, TextFrame, PlacedItem, RasterItem, etc.)
        state.leafCount++;
        try {
            var b = item.geometricBounds; // [left, top, right, bottom]
            if (b && b.length === 4) {
                if (!state.hasBounds) {
                    state.bounds = [b[0], b[1], b[2], b[3]];
                    state.hasBounds = true;
                } else {
                    if (b[0] < state.bounds[0]) state.bounds[0] = b[0]; // min left
                    if (b[1] > state.bounds[1]) state.bounds[1] = b[1]; // max top
                    if (b[2] > state.bounds[2]) state.bounds[2] = b[2]; // max right
                    if (b[3] < state.bounds[3]) state.bounds[3] = b[3]; // min bottom
                }
            }
        } catch (e) {}
    }

    $.global.camcut_getDocStatus = function () {
        try {
            if (app.documents.length === 0) {
                return toJson({ ok: true, hasDoc: false, selCount: 0, markCount: 0, appVersion: app.version });
            }
            var doc = app.activeDocument;
            var sel = getSelectionArray(doc);
            var st = { foundLegacyMark: false, markCount: 0, markName: "", leafCount: 0, hasBounds: false, bounds: [0, 0, 0, 0] };
            for (var i = 0; i < sel.length; i++) {
                collectSelectionInfo(sel[i], st);
            }
            return toJson({
                ok: true,
                hasDoc: true,
                docName: doc.name,
                selCount: sel.length,
                leafCount: st.leafCount,
                markCount: st.markCount,
                appVersion: app.version
            });
        } catch (e) {
            return toJson({ ok: false, error: e.message || String(e) });
        }
    };

    $.global.camcut_checkAddMark = function () {
        try {
            if (app.documents.length === 0) {
                return toJson({ ok: false, code: "NO_DOC", error: "No active document." });
            }
            var doc = app.activeDocument;
            var sel = getSelectionArray(doc);
            if (sel.length === 0) {
                return toJson({ ok: false, code: "NO_SELECTION", error: "Please select objects first!" });
            }
            var st = { foundLegacyMark: false, markCount: 0, markName: "", leafCount: 0, hasBounds: false, bounds: [0, 0, 0, 0] };
            for (var i = 0; i < sel.length; i++) {
                collectSelectionInfo(sel[i], st);
            }
            if (st.foundLegacyMark) {
                return toJson({ ok: false, code: "FIND_MARK", error: "Find Mark!\nSelect another object, please!" });
            }
            if (!st.hasBounds) {
                return toJson({ ok: false, code: "NO_SELECTION", error: "Please select objects first!" });
            }
            return toJson({
                ok: true,
                bounds: st.bounds,
                leafCount: st.leafCount
            });
        } catch (e) {
            return toJson({ ok: false, code: "EXCEPTION", error: e.message || String(e) });
        }
    };

    // -------------------------------------------------------------------------
    // Mark Drawing (1:1 geometry match with 0x29a0, 0x5100, 0x5690, 0x6590)
    // -------------------------------------------------------------------------

    function drawPageBoxMark(doc, layer, bold, blackColor) {
        var ab = getActiveArtboardRect(doc);
        var docW = ab[2] - ab[0];
        var docH = ab[1] - ab[3];
        var boxW = docW - mm2pt(10);
        var boxH = docH - mm2pt(16);
        var x0 = ab[0] + mm2pt(5);
        var y0 = ab[1] - mm2pt(8);
        var strokeW = bold ? mm2pt(1.0) : mm2pt(0.6);

        var grp = layer.groupItems.add();
        grp.name = "CamCut RegMark Mark X00 Y00";
        addStrokedPath(
            grp,
            [
                [x0, y0],
                [x0, y0 - boxH],
                [x0 + boxW, y0 - boxH],
                [x0 + boxW, y0]
            ],
            true,
            strokeW,
            blackColor
        );
        return grp;
    }

    function drawStandardMarks(layer, ox, oy, W, H, bold, mSize, exnbs, eynbs, blackColor) {
        var strokeW = bold ? mm2pt(1.0) : mm2pt(0.6);
        var ms = mm2pt(mSize);
        var len8 = mm2pt(8);
        var stepX = exnbs > 0 ? (W / (exnbs + 1)) : 0;
        var stepY = eynbs > 0 ? (H / (eynbs + 1)) : 0;

        var grp = layer.groupItems.add();
        grp.name = "CamCut RegMark Mark X" + pad2(exnbs) + " Y" + pad2(eynbs);

        // 1. Bottom-Left L-corner
        addStrokedPath(grp, [
            [ox + ms, oy],
            [ox, oy],
            [ox, oy + ms]
        ], false, strokeW, blackColor);

        // 2. Left edge intermediate T-marks (i = 1..eynbs)
        for (var i = 1; i <= eynbs; i++) {
            var ly = oy + i * stepY;
            addStrokedPath(grp, [[ox, ly - ms], [ox, ly + ms]], false, strokeW, blackColor);
            addStrokedPath(grp, [[ox, ly], [ox + len8, ly]], false, strokeW, blackColor);
        }

        // 3. Top-Left L-corner
        addStrokedPath(grp, [
            [ox, oy + H - ms],
            [ox, oy + H],
            [ox + ms, oy + H]
        ], false, strokeW, blackColor);

        // 4. Top-Left orientation dash (3mm gap + 3mm bar)
        addStrokedPath(grp, [
            [ox + mm2pt(mSize + 3), oy + H],
            [ox + mm2pt(mSize + 6), oy + H]
        ], false, strokeW, blackColor);

        // 5. Top-Right L-corner
        addStrokedPath(grp, [
            [ox + W - ms, oy + H],
            [ox + W, oy + H],
            [ox + W, oy + H - ms]
        ], false, strokeW, blackColor);

        // 6. Right edge intermediate T-marks (i = 1..eynbs)
        for (var j = 1; j <= eynbs; j++) {
            var ry = oy + j * stepY;
            addStrokedPath(grp, [[ox + W, ry - ms], [ox + W, ry + ms]], false, strokeW, blackColor);
            addStrokedPath(grp, [[ox + W, ry], [ox + W - len8, ry]], false, strokeW, blackColor);
        }

        // 7. Bottom-Right L-corner
        addStrokedPath(grp, [
            [ox + W - ms, oy],
            [ox + W, oy],
            [ox + W, oy + ms]
        ], false, strokeW, blackColor);

        // 8. Bottom edge intermediate T-marks (i = 1..exnbs)
        for (var k = 1; k <= exnbs; k++) {
            var bx = ox + k * stepX;
            addStrokedPath(grp, [[bx - ms, oy], [bx + ms, oy]], false, strokeW, blackColor);
            addStrokedPath(grp, [[bx, oy], [bx, oy + len8]], false, strokeW, blackColor);
        }

        // 9. Top edge intermediate T-marks (i = 1..exnbs)
        for (var m = 1; m <= exnbs; m++) {
            var tx = ox + m * stepX;
            addStrokedPath(grp, [[tx - ms, oy + H], [tx + ms, oy + H]], false, strokeW, blackColor);
            addStrokedPath(grp, [[tx, oy + H], [tx, oy + H - len8]], false, strokeW, blackColor);
        }

        return grp;
    }

    function drawSubMarks(layer, ox, oy, W, H, blackColor) {
        var strokeW = mm2pt(0.6);
        var d50 = mm2pt(50);
        var d80 = mm2pt(80);
        var d30 = mm2pt(30);
        var d7 = mm2pt(7);

        var grp = layer.groupItems.add();
        grp.name = "CamCut RegMark SubMark";

        // Bottom-left U-bracket
        var x1 = ox + d50;
        addStrokedPath(grp, [[x1, oy - d7], [x1, oy], [x1 + d30, oy], [x1 + d30, oy - d7]], false, strokeW, blackColor);

        // Bottom-right U-bracket
        var x2 = ox + W - d80;
        addStrokedPath(grp, [[x2, oy - d7], [x2, oy], [x2 + d30, oy], [x2 + d30, oy - d7]], false, strokeW, blackColor);

        // Top-left inverted U-bracket
        var x3 = ox + d50;
        var yt = oy + H;
        addStrokedPath(grp, [[x3, yt + d7], [x3, yt], [x3 + d30, yt], [x3 + d30, yt + d7]], false, strokeW, blackColor);

        // Top-right inverted U-bracket
        var x4 = ox + W - d80;
        addStrokedPath(grp, [[x4, yt + d7], [x4, yt], [x4 + d30, yt], [x4 + d30, yt + d7]], false, strokeW, blackColor);

        return grp;
    }

    function drawQrMarks(layer, ox, oy, W, H, qr, blackColor) {
        var N = qr.size;
        var rows = qr.rows;
        var qrText = qr.text || "";
        var cellPt = mm2pt(9.0 / N);

        var grp = layer.groupItems.add();
        grp.name = "CamCut RegMark QRCode:" + qrText;

        var corners = [
            [ox + mm2pt(22),     oy + mm2pt(4.5)],
            [ox + W - mm2pt(31), oy + mm2pt(4.5)],
            [ox + mm2pt(22),     oy + H + mm2pt(4.5)],
            [ox + W - mm2pt(31), oy + H + mm2pt(4.5)]
        ];

        for (var k = 0; k < 4; k++) {
            var qx = corners[k][0];
            var qy = corners[k][1];
            for (var r = 0; r < N; r++) {
                var rowStr = rows[r] || "";
                var py = qy - r * cellPt;
                for (var c = 0; c < N; c++) {
                    if (rowStr.charAt(c) === "Y") {
                        var px = qx + c * cellPt;
                        addFilledRect(grp, px, py, cellPt, blackColor);
                    }
                }
            }
        }

        // Draw outlined QR job ID labels (bottom inverted 180 deg, top upright)
        if (qrText.length > 0) {
            try {
                var tf = layer.textFrames.pointText([ox, oy]);
                tf.contents = qrText;
                tf.textRange.characterAttributes.fillColor = blackColor;

                var out1 = tf.createOutline();
                try { tf.remove(); } catch (eRemove) {}

                var out2 = out1.duplicate();

                // Bottom label: rotated 180 deg, centered horizontally, top aligned to oy
                out1.rotate(180);
                var b1 = out1.geometricBounds;
                var dx1 = (ox + W / 2.0) - (b1[0] + b1[2]) / 2.0;
                var dy1 = oy - b1[1];
                out1.translate(dx1, dy1);

                // Top label: upright, centered horizontally, bottom aligned to oy + H
                var b2 = out2.geometricBounds;
                var dx2 = (ox + W / 2.0) - (b2[0] + b2[2]) / 2.0;
                var dy2 = (oy + H) - b2[3];
                out2.translate(dx2, dy2);

                out1.move(grp, ElementPlacement.PLACEATEND);
                out2.move(grp, ElementPlacement.PLACEATEND);
            } catch (eTxt) {
                // Non-fatal if font outline fails; QR dots are already drawn
            }
        }

        return grp;
    }

    $.global.camcut_drawMarks = function (payloadJson) {
        try {
            if (app.documents.length === 0) {
                return toJson({ ok: false, error: "No active document." });
            }
            var payload = parseJson(payloadJson);
            var cfg = payload.config;
            var qr = payload.qr;
            var bounds = payload.bounds; // [left, top, right, bottom]

            var doc = app.activeDocument;
            var layer = getTargetLayer(doc);
            var blackColor = createBlackColor(doc);

            var rectLeft = bounds[0];
            var rectTop = bounds[1];
            var rectRight = bounds[2];
            var rectBottom = bounds[3];
            var markSpc = cfg.markSpc;

            if (cfg.pageMark === 1) {
                var ab = getActiveArtboardRect(doc);
                rectLeft = ab[0] + mm2pt(cfg.textLR);
                rectTop = ab[1] - mm2pt(cfg.textUD);
                rectRight = ab[2] - mm2pt(cfg.textLR);
                rectBottom = ab[3] + mm2pt(cfg.textUD);
                markSpc = 0;
            }

            var ox = rectLeft - mm2pt(markSpc);
            var oy = rectBottom - mm2pt(markSpc);
            var W = (rectRight - rectLeft) + mm2pt(2 * markSpc);
            var H = (rectTop - rectBottom) + mm2pt(2 * markSpc);

            var exnbs = cfg.marktype === 0 ? 0 : cfg.exnbs;
            var eynbs = cfg.marktype === 0 ? 0 : cfg.eynbs;

            if (cfg.addPageBox === 1) {
                drawPageBoxMark(doc, layer, cfg.bold === 1, blackColor);
                app.redraw();
                return toJson({ ok: true, mode: "pageBox" });
            }

            var markGrp = drawStandardMarks(layer, ox, oy, W, H, cfg.bold === 1, cfg.mSize, exnbs, eynbs, blackColor);
            var subGrp = null;
            var qrGrp = null;

            if (cfg.subMark === 1) {
                subGrp = drawSubMarks(layer, ox, oy, W, H, blackColor);
            }
            if (cfg.addQRCode === 1 && qr && qr.size >= 10) {
                qrGrp = drawQrMarks(layer, ox, oy, W, H, qr, blackColor);
            }

            if (subGrp !== null || qrGrp !== null) {
                var outerGrp = layer.groupItems.add();
                outerGrp.name = "CameraCut Marks";
                markGrp.move(outerGrp, ElementPlacement.PLACEATEND);
                if (subGrp !== null) subGrp.move(outerGrp, ElementPlacement.PLACEATEND);
                if (qrGrp !== null) qrGrp.move(outerGrp, ElementPlacement.PLACEATEND);
            }

            app.redraw();
            return toJson({
                ok: true,
                mode: cfg.marktype === 0 ? "fourMark" : "multiMark",
                exnbs: exnbs,
                eynbs: eynbs,
                hasSubMark: subGrp !== null,
                hasQR: qrGrp !== null
            });
        } catch (e) {
            return toJson({ ok: false, error: e.message || String(e) });
        }
    };

    // -------------------------------------------------------------------------
    // Cubic Bezier Flattening & HPGL Export (1:1 match with 0x8ce0 / 0xa4b0)
    // -------------------------------------------------------------------------

    function flattenCubic(x0, y0, x1, y1, x2, y2, x3, y3, tolSq, depth, outPts) {
        // Straight line shortcut
        var h1x = x1 - x0, h1y = y1 - y0;
        var h2x = x2 - x3, h2y = y2 - y3;
        if ((h1x * h1x + h1y * h1y) < 1e-8 && (h2x * h2x + h2y * h2y) < 1e-8) {
            outPts.push([x3, y3]);
            return;
        }

        if (depth >= MAX_SUBDIV_DEPTH) {
            outPts.push([x3, y3]);
            return;
        }

        // Exact De Casteljau flatness bound: max deviation of control points from chord P0->P3
        var dx = x3 - x0;
        var dy = y3 - y0;
        var lenSq = dx * dx + dy * dy;

        var d1Sq, d2Sq;
        if (lenSq < 1e-10) {
            d1Sq = h1x * h1x + h1y * h1y;
            d2Sq = h2x * h2x + h2y * h2y;
        } else {
            // Distance squared from P1 and P2 to infinite line through P0-P3, plus projection check
            var c1 = (x1 - x0) * dy - (y1 - y0) * dx;
            var c2 = (x2 - x0) * dy - (y2 - y0) * dx;
            d1Sq = (c1 * c1) / lenSq;
            d2Sq = (c2 * c2) / lenSq;
            // Also guard against handles extending past endpoints on tight S-curves / hairpins
            var t1 = ((x1 - x0) * dx + (y1 - y0) * dy) / lenSq;
            var t2 = ((x2 - x0) * dx + (y2 - y0) * dy) / lenSq;
            if (t1 < 0) d1Sq = h1x * h1x + h1y * h1y;
            else if (t1 > 1) { var e1x = x1 - x3, e1y = y1 - y3; d1Sq = e1x * e1x + e1y * e1y; }
            if (t2 < 0) { var e2x = x2 - x0, e2y = y2 - y0; d2Sq = e2x * e2x + e2y * e2y; }
            else if (t2 > 1) d2Sq = h2x * h2x + h2y * h2y;
        }

        // Cubic Bezier stays within 3/4 * max(d1, d2) of the chord (so 9/16 * max(d1Sq, d2Sq) <= tolSq)
        if (0.5625 * (d1Sq > d2Sq ? d1Sq : d2Sq) <= tolSq) {
            outPts.push([x3, y3]);
            return;
        }

        // De Casteljau midpoint split
        var x01 = (x0 + x1) * 0.5, y01 = (y0 + y1) * 0.5;
        var x12 = (x1 + x2) * 0.5, y12 = (y1 + y2) * 0.5;
        var x23 = (x2 + x3) * 0.5, y23 = (y2 + y3) * 0.5;
        var x012 = (x01 + x12) * 0.5, y012 = (y01 + y12) * 0.5;
        var x123 = (x12 + x23) * 0.5, y123 = (y12 + y23) * 0.5;
        var x0123 = (x012 + x123) * 0.5, y0123 = (y012 + y123) * 0.5;

        flattenCubic(x0, y0, x01, y01, x012, y012, x0123, y0123, tolSq, depth + 1, outPts);
        flattenCubic(x0123, y0123, x123, y123, x23, y23, x3, y3, tolSq, depth + 1, outPts);
    }

    function exportPathItem(pathItem, tolSq, chunks, stats) {
        if (pathItem.guides) return;
        var pts = pathItem.pathPoints;
        var count = pts.length;
        if (count < 2) return;

        var flat = [];
        var a0 = pts[0].anchor;
        flat.push([a0[0], a0[1]]);

        for (var i = 0; i < count - 1; i++) {
            var pA = pts[i];
            var pB = pts[i + 1];
            flattenCubic(
                pA.anchor[0], pA.anchor[1],
                pA.rightDirection[0], pA.rightDirection[1],
                pB.leftDirection[0], pB.leftDirection[1],
                pB.anchor[0], pB.anchor[1],
                tolSq, 0, flat
            );
        }

        if (pathItem.closed) {
            var pLast = pts[count - 1];
            var pFirst = pts[0];
            flattenCubic(
                pLast.anchor[0], pLast.anchor[1],
                pLast.rightDirection[0], pLast.rightDirection[1],
                pFirst.leftDirection[0], pFirst.leftDirection[1],
                pFirst.anchor[0], pFirst.anchor[1],
                tolSq, 0, flat
            );
        }

        var lines = [];
        for (var j = 0; j < flat.length; j++) {
            var hx = roundAway(flat[j][0] * HPGL_SCALE);
            var hy = roundAway(flat[j][1] * HPGL_SCALE);
            if (j === 0) {
                lines.push("PU" + hx + " " + hy + ";\n");
            } else {
                lines.push("PD" + hx + " " + hy + ";\n");
            }
        }
        chunks.push(lines.join(""));
        stats.pathCount++;
    }

    function exportPathsOnly(item, tolSq, chunks, stats) {
        if (!item) return;
        if (item.typename === "PathItem") {
            exportPathItem(item, tolSq, chunks, stats);
        } else if (item.typename === "CompoundPathItem") {
            for (var i = 0; i < item.pathItems.length; i++) {
                exportPathItem(item.pathItems[i], tolSq, chunks, stats);
            }
        } else if (item.typename === "GroupItem") {
            for (var j = 0; j < item.pageItems.length; j++) {
                exportPathsOnly(item.pageItems[j], tolSq, chunks, stats);
            }
        }
    }

    function exportItemRecursive(item, tolSq, chunks, stats) {
        if (!item) return;
        var nm = "";
        try { nm = item.name || ""; } catch (e) {}

        if (startsWith(nm, "CamCut RegMark QRCode")) {
            chunks.push(nm + ";\n");
            stats.hasQR = true;
            return; // Skip QR child geometry
        }
        if (startsWith(nm, "CamCut RegMark SubMark")) {
            chunks.push(nm + ";\n");
            stats.hasSubMark = true;
            return; // Skip SubMark child geometry
        }
        if (startsWith(nm, "CamCut RegMark Mark")) {
            chunks.push("SP3;\n");
            exportPathsOnly(item, tolSq, chunks, stats);
            chunks.push("SP0;\r\n");
            stats.markExported = true;
            return;
        }

        if (item.typename === "PathItem") {
            exportPathItem(item, tolSq, chunks, stats);
        } else if (item.typename === "CompoundPathItem") {
            for (var i = 0; i < item.pathItems.length; i++) {
                exportPathItem(item.pathItems[i], tolSq, chunks, stats);
            }
        } else if (item.typename === "GroupItem") {
            for (var j = 0; j < item.pageItems.length; j++) {
                exportItemRecursive(item.pageItems[j], tolSq, chunks, stats);
            }
        }
    }

    $.global.__camcut_host_version = 2;

    $.global.camcut_exportJob = function (jobPath, allowReturnData) {
        try {
            if (app.documents.length === 0) {
                return toJson({ ok: false, code: "NO_DOC", error: "No active document." });
            }
            var doc = app.activeDocument;
            var sel = getSelectionArray(doc);
            if (sel.length === 0) {
                return toJson({ ok: false, code: "NO_SELECTION", error: "Select Mark or Object, please!" });
            }

            // Scan selection for marks (matches 0x8ce0 / 0x9730)
            var st = { foundLegacyMark: false, markCount: 0, markName: "", leafCount: 0, hasBounds: false, bounds: [0, 0, 0, 0] };
            for (var i = 0; i < sel.length; i++) {
                collectSelectionInfo(sel[i], st);
            }

            if (st.markCount > 1) {
                return toJson({ ok: false, code: "MULTI_MARK", error: "Don't select multiple Mark!" });
            }

            var markX = 0;
            var markY = 0;
            if (st.markCount === 0) {
                markX = 1000;
                markY = 1000;
            } else {
                // Match original sscanf(name, "CamCut RegMark Mark %2d %2d", &x, &y)
                var m = /^CamCut RegMark Mark\s+(-?\d+)\s+(-?\d+)/.exec(st.markName);
                if (m) {
                    markX = parseInt(m[1], 10);
                    markY = parseInt(m[2], 10);
                }
            }

            var tolPt = mm2pt(FLATNESS_MM);
            var tolSq = tolPt * tolPt;
            var chunks = ["IN;\nSP1;\n"];
            var stats = { pathCount: 0, markExported: false, hasQR: false, hasSubMark: false };

            for (var k = 0; k < sel.length; k++) {
                exportItemRecursive(sel[k], tolSq, chunks, stats);
            }

            chunks.push("SP0;");

            var hpglText = chunks.join("");
            var targetPath = jobPath;
            if (!targetPath) {
                targetPath = Folder.temp.fsName + "/skycutexport.job";
            }

            var candidates = [];
            candidates.push(targetPath);
            var normPath = String(targetPath).replace(/\\/g, "/");
            if (normPath !== targetPath) {
                candidates.push(normPath);
            }
            var fallbackTemp = Folder.temp.fsName + "/skycutexport.job";
            if (fallbackTemp !== targetPath && fallbackTemp !== normPath) {
                candidates.push(fallbackTemp);
            }

            var writtenPath = null;
            var lastErr = "";
            for (var c = 0; c < candidates.length; c++) {
                try {
                    var outFile = new File(candidates[c]);
                    if (outFile.exists) {
                        try { outFile.remove(); } catch (remErr) {}
                    }
                    outFile.encoding = "BINARY";
                    if (outFile.open("w")) {
                        outFile.write(hpglText);
                        outFile.close();
                        writtenPath = outFile.fsName;
                        break;
                    } else {
                        lastErr = outFile.error || "";
                    }
                } catch (ioErr) {
                    lastErr = ioErr.message || String(ioErr);
                }
            }

            if (!writtenPath) {
                if (allowReturnData) {
                    return toJson({
                        ok: true,
                        needsNodeWrite: true,
                        hpglData: hpglText,
                        jobPath: targetPath,
                        markX: markX,
                        markY: markY,
                        markFound: st.markCount === 1,
                        pathCount: stats.pathCount,
                        hasQR: stats.hasQR,
                        hasSubMark: stats.hasSubMark
                    });
                }
                return toJson({
                    ok: false,
                    code: "OPEN_ERROR",
                    error: "open error: " + targetPath + (lastErr ? " (" + lastErr + ")" : "")
                });
            }

            return toJson({
                ok: true,
                jobPath: writtenPath,
                markX: markX,
                markY: markY,
                markFound: st.markCount === 1,
                pathCount: stats.pathCount,
                hasQR: stats.hasQR,
                hasSubMark: stats.hasSubMark
            });
        } catch (e) {
            return toJson({ ok: false, code: "EXCEPTION", error: e.message || String(e) });
        }
    };
})();
