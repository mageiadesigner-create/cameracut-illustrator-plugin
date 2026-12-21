/*
 * CameraCut AI - Standalone File > Scripts Helper (Shared loader)
 * Sends currently selected artwork & marks to CameraCutAI.exe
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

    var jobPath = Folder.temp.fsName + "\\skycutexport.job";
    var exp = eval("(" + camcut_exportJob(jobPath) + ")");
    if (!exp.ok) {
        alert(exp.error || "Select Mark or Object, please!");
        return;
    }

    var res = runBridgeSync("sendjob " + exp.markX + " " + exp.markY);
    if (!res.ok) {
        alert(res.error || "Failure to start CameraCut!");
    }
})();
