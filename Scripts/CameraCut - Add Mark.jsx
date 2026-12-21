/*
 * CameraCut AI - Add Registration Marks (Standalone File > Scripts shortcut)
 */
#target illustrator

(function () {
    var extCandidates = [
        "C:/Program Files (x86)/Common Files/Adobe/CEP/extensions/com.cameracut.ai2026",
        Folder.userData.fsName + "/Adobe/CEP/extensions/com.cameracut.ai2026"
    ];

    var extDir = null;
    for (var i = 0; i < extCandidates.length; i++) {
        if (new File(extCandidates[i] + "/jsx/host.jsx").exists) {
            extDir = extCandidates[i];
            break;
        }
    }
    if (!extDir) {
        alert("CameraCut AI 2026 extension is not installed.\nPlease run Install_CameraCutAI_2026.bat first.");
        return;
    }

    $.evalFile(new File(extDir + "/jsx/host.jsx"));
    var bridgeExe = new File(extDir + "/bin/CameraCutBridge.exe");
    if (!bridgeExe.exists) {
        alert("CameraCutBridge.exe is missing. Please reinstall CameraCut AI 2026.");
        return;
    }

    function runBridgeSync(cmdLine) {
        var cmdFile = new File(Folder.temp.fsName + "/camcut_bridge_cmd.txt");
        var resFile = new File(Folder.temp.fsName + "/camcut_bridge_res.json");
        if (resFile.exists) resFile.remove();
        cmdFile.encoding = "UTF-8";
        cmdFile.open("w");
        cmdFile.write(cmdLine);
        cmdFile.close();

        bridgeExe.execute();

        var waited = 0;
        while (!resFile.exists && waited < 120000) {
            $.sleep(100);
            waited += 100;
        }
        if (!resFile.exists) {
            return { ok: false, error: "Timed out waiting for CameraCutAI." };
        }
        $.sleep(50);
        resFile.encoding = "UTF-8";
        resFile.open("r");
        var txt = resFile.read();
        resFile.close();
        try { resFile.remove(); } catch (e) {}
        return eval("(" + txt + ")");
    }

    var chk = eval("(" + camcut_checkAddMark() + ")");
    if (!chk.ok) {
        alert(chk.error || "Please select objects first!");
        return;
    }

    var res = runBridgeSync("addmark");
    if (!res.ok) {
        alert(res.error || "Failure to start CameraCut!");
        return;
    }
    if (!res.accepted) {
        return;
    }
    if (res.qrError) {
        alert(res.qrError);
    }

    // Build JSON payload safely in ES3
    function esc(s) {
        return String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    }
    var cfg = res.config;
    var qrPart = "null";
    if (res.qr && res.qr.rows) {
        var rowsOut = [];
        for (var r = 0; r < res.qr.rows.length; r++) {
            rowsOut.push('"' + esc(res.qr.rows[r]) + '"');
        }
        qrPart = '{"text":"' + esc(res.qr.text) + '","size":' + res.qr.size + ',"rows":[' + rowsOut.join(",") + ']}';
    }
    var payload = '{"config":{' +
        '"subMark":' + cfg.subMark + ',' +
        '"addQRCode":' + cfg.addQRCode + ',' +
        '"pageMark":' + cfg.pageMark + ',' +
        '"addPageBox":' + cfg.addPageBox + ',' +
        '"wDefault":' + cfg.wDefault + ',' +
        '"bold":' + cfg.bold + ',' +
        '"markSpc":' + cfg.markSpc + ',' +
        '"mSize":' + cfg.mSize + ',' +
        '"exnbs":' + cfg.exnbs + ',' +
        '"eynbs":' + cfg.eynbs + ',' +
        '"textLR":' + cfg.textLR + ',' +
        '"textUD":' + cfg.textUD + ',' +
        '"marktype":' + cfg.marktype +
        '},"qr":' + qrPart + ',"bounds":[' + chk.bounds.join(",") + ']}';

    var drawRes = eval("(" + camcut_drawMarks(payload) + ")");
    if (!drawRes.ok) {
        alert(drawRes.error || "Failed to draw marks.");
    }
})();
