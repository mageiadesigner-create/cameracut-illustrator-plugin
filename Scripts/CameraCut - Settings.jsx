/*
 * CameraCut AI - Open Settings Dialog (Standalone File > Scripts shortcut)
 */
#target illustrator

(function () {
    var extCandidates = [
        "C:/Program Files (x86)/Common Files/Adobe/CEP/extensions/com.cameracut.ai2026",
        Folder.userData.fsName + "/Adobe/CEP/extensions/com.cameracut.ai2026"
    ];

    var extDir = null;
    for (var i = 0; i < extCandidates.length; i++) {
        if (new File(extCandidates[i] + "/bin/CameraCutBridge.exe").exists) {
            extDir = extCandidates[i];
            break;
        }
    }
    if (!extDir) {
        alert("CameraCut AI 2026 extension is not installed.\nPlease run Install_CameraCutAI_2026.bat first.");
        return;
    }

    var bridgeExe = new File(extDir + "/bin/CameraCutBridge.exe");
    var cmdFile = new File(Folder.temp.fsName + "/camcut_bridge_cmd.txt");
    var resFile = new File(Folder.temp.fsName + "/camcut_bridge_res.json");
    if (resFile.exists) resFile.remove();
    cmdFile.encoding = "UTF-8";
    cmdFile.open("w");
    cmdFile.write("settings");
    cmdFile.close();

    bridgeExe.execute();

    var waited = 0;
    while (!resFile.exists && waited < 120000) {
        $.sleep(100);
        waited += 100;
    }
    if (resFile.exists) {
        resFile.encoding = "UTF-8";
        resFile.open("r");
        var txt = resFile.read();
        resFile.close();
        try { resFile.remove(); } catch (e) {}
        var res = eval("(" + txt + ")");
        if (!res.ok) {
            alert(res.error || "Failure to start CameraCut!");
        }
    }
})();
