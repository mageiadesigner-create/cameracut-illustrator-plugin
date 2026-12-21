/*
 * CameraCut AI Panel Controller for Adobe Illustrator (2019 - 2026+)
 * Coordinates ExtendScript (jsx/host.jsx) with native Windows IPC (bin/CameraCutBridge.exe).
 */
(function () {
    "use strict";

    var csInterface = new CSInterface();
    var nodeFs = null;
    var nodePath = null;
    var nodeCp = null;
    var nodeOs = null;

    try {
        if (typeof require === "function") {
            nodeFs = require("fs");
            nodePath = require("path");
            nodeCp = require("child_process");
            nodeOs = require("os");
        }
    } catch (e) {
        // Node.js unavailable (check --enable-nodejs in manifest.xml)
    }

    var I18N = {
        en: {
            output: "Send to Plotter",
            addMark: "Add Mark",
            settings: "Setting",
            appState: "CameraCutAI",
            selState: "Selection",
            running: "Connected",
            installed: "Ready",
            missing: "Not installed",
            noDoc: "No document",
            noSel: "Nothing selected",
            selItems: function (n, m) {
                return n + " item" + (n === 1 ? "" : "s") + (m > 0 ? " + Mark" : "");
            },
            errNoSelection: "Select Mark or Object, please!",
            errMultiMark: "Don't select multiple Mark!",
            errFindMark: "Find Mark! Select another object, please!",
            errStart: "Failure to start CameraCut!",
            errNoNode: "CEP Node.js runtime is disabled. Reinstall extension.",
            msgSent: function (paths, markFound) {
                return "Sent " + paths + " path" + (paths === 1 ? "" : "s") + (markFound ? " (with Mark)" : "") + " to CameraCutAI.";
            },
            msgMarkAdded: "Registration marks added.",
            msgMarkCancelled: "Add Mark cancelled.",
            msgWorking: "Communicating with CameraCutAI..."
        },
        zh: {
            output: "开始刻绘",
            addMark: "增加标记",
            settings: "设置",
            appState: "CameraCutAI",
            selState: "当前选择",
            running: "已连接",
            installed: "就绪",
            missing: "未安装",
            noDoc: "无打开文档",
            noSel: "未选择对象",
            selItems: function (n, m) {
                return "已选 " + n + " 项" + (m > 0 ? " (含标记)" : "");
            },
            errNoSelection: "请选择切割对象!",
            errMultiMark: "不能选择多组标记!",
            errFindMark: "所选对象已经增加了标记!",
            errStart: "启动 CameraCut 不成功!",
            errNoNode: "Node.js 未启用，请重新安装插件。",
            msgSent: function (paths, markFound) {
                return "已发送 " + paths + " 条路径" + (markFound ? "（含定位标记）" : "") + "到 CameraCutAI。";
            },
            msgMarkAdded: "已添加定位标记。",
            msgMarkCancelled: "已取消添加标记。",
            msgWorking: "正在连接 CameraCutAI..."
        }
    };

    var currentLang = "en";
    var isBusy = false;
    var toastTimer = null;

    var elBtnOutput = document.getElementById("btnOutput");
    var elBtnAddMark = document.getElementById("btnAddMark");
    var elBtnSettings = document.getElementById("btnSettings");
    var elBtnRefresh = document.getElementById("btnRefresh");
    var elLblOutput = document.getElementById("lblOutput");
    var elLblAddMark = document.getElementById("lblAddMark");
    var elLblSettings = document.getElementById("lblSettings");
    var elLblAppState = document.getElementById("lblAppState");
    var elLblSelState = document.getElementById("lblSelState");
    var elValAppState = document.getElementById("valAppState");
    var elValSelState = document.getElementById("valSelState");
    var elAppVersionBadge = document.getElementById("appVersionBadge");
    var elToast = document.getElementById("toast");

    function t() {
        return I18N[currentLang] || I18N.en;
    }

    function applyLanguage(langId) {
        currentLang = (langId === 0) ? "zh" : "en";
        var s = t();
        elLblOutput.textContent = s.output;
        elLblAddMark.textContent = s.addMark;
        elLblSettings.textContent = s.settings;
        elLblAppState.textContent = s.appState;
        elLblSelState.textContent = s.selState;
    }

    function setBusy(busy) {
        isBusy = busy;
        elBtnOutput.disabled = busy;
        elBtnAddMark.disabled = busy;
        elBtnSettings.disabled = busy;
    }

    function showToast(msg, kind, durationMs) {
        if (toastTimer) {
            clearTimeout(toastTimer);
            toastTimer = null;
        }
        elToast.textContent = msg;
        elToast.className = "toast " + (kind || "info");
        if (durationMs && durationMs > 0) {
            toastTimer = setTimeout(function () {
                elToast.className = "toast hidden";
            }, durationMs);
        }
    }

    function applyTheme() {
        var env = csInterface.getHostEnvironment();
        if (!env || !env.appSkinInfo) return;
        var bg = env.appSkinInfo.panelBackgroundColor.color;
        var r = Math.round(bg.red);
        var g = Math.round(bg.green);
        var b = Math.round(bg.blue);
        var isLight = (r * 0.299 + g * 0.587 + b * 0.114) > 128;

        var root = document.documentElement.style;
        root.setProperty("--bg", "rgb(" + r + "," + g + "," + b + ")");
        if (isLight) {
            root.setProperty("--surface", "rgb(" + Math.max(0, r - 14) + "," + Math.max(0, g - 14) + "," + Math.max(0, b - 14) + ")");
            root.setProperty("--surface-hover", "rgb(" + Math.max(0, r - 26) + "," + Math.max(0, g - 26) + "," + Math.max(0, b - 26) + ")");
            root.setProperty("--border", "rgb(" + Math.max(0, r - 42) + "," + Math.max(0, g - 42) + "," + Math.max(0, b - 42) + ")");
            root.setProperty("--text", "#222222");
            root.setProperty("--muted", "#555555");
        } else {
            root.setProperty("--surface", "rgb(" + Math.min(255, r + 13) + "," + Math.min(255, g + 13) + "," + Math.min(255, b + 13) + ")");
            root.setProperty("--surface-hover", "rgb(" + Math.min(255, r + 26) + "," + Math.min(255, g + 26) + "," + Math.min(255, b + 26) + ")");
            root.setProperty("--border", "rgb(" + Math.min(255, r + 34) + "," + Math.min(255, g + 34) + "," + Math.min(255, b + 34) + ")");
            root.setProperty("--text", "#ececec");
            root.setProperty("--muted", "#a4a4a4");
        }
    }

    function getBridgePath() {
        var extPath = csInterface.getSystemPath(SystemPath.EXTENSION);
        return nodePath.join(extPath, "bin", "CameraCutBridge.exe");
    }

    function getTempJobPath() {
        var tmpDir = nodeOs.tmpdir();
        try {
            if (nodeFs && nodeFs.realpathSync) {
                tmpDir = (nodeFs.realpathSync.native || nodeFs.realpathSync)(tmpDir);
            }
        } catch (e) {}
        return nodePath.join(tmpDir, "skycutexport.job");
    }

    function runBridge(args) {
        return new Promise(function (resolve) {
            if (!nodeCp || !nodePath) {
                resolve({ ok: false, error: t().errNoNode });
                return;
            }
            var bridgeExe = getBridgePath();
            if (!nodeFs.existsSync(bridgeExe)) {
                resolve({ ok: false, error: "Bridge missing: " + bridgeExe });
                return;
            }
            nodeCp.execFile(
                bridgeExe,
                args,
                { encoding: "utf8", windowsHide: true, timeout: 120000 },
                function (err, stdout, stderr) {
                    var raw = (stdout || "").trim();
                    if (raw) {
                        try {
                            resolve(JSON.parse(raw));
                            return;
                        } catch (parseErr) {}
                    }
                    if (err) {
                        resolve({ ok: false, error: err.message || String(err) });
                        return;
                    }
                    resolve({ ok: false, error: stderr || "Empty response from CameraCutBridge." });
                }
            );
        });
    }

    var hostLoaded = false;

    function ensureHostLoaded() {
        return new Promise(function (resolve) {
            if (hostLoaded || !nodePath) {
                resolve();
                return;
            }
            csInterface.evalScript('typeof camcut_getDocStatus === "function" && $.global.__camcut_host_version === 2 ? "1" : "0"', function (res) {
                if (res === "1") {
                    hostLoaded = true;
                    resolve();
                    return;
                }
                var extPath = csInterface.getSystemPath(SystemPath.EXTENSION);
                var jsxPath = nodePath.join(extPath, "jsx", "host.jsx");
                csInterface.evalScript('$.evalFile("' + escapeJsxString(jsxPath) + '")', function () {
                    hostLoaded = true;
                    resolve();
                });
            });
        });
    }

    function evalHost(expr) {
        return ensureHostLoaded().then(function () {
            return new Promise(function (resolve) {
                csInterface.evalScript(expr, function (res) {
                    if (!res || res === "EvalScript error.") {
                        resolve({ ok: false, error: "ExtendScript error." });
                        return;
                    }
                    try {
                        resolve(JSON.parse(res));
                    } catch (e) {
                        resolve({ ok: false, error: "Invalid host response: " + res });
                    }
                });
            });
        });
    }

    function escapeJsxString(s) {
        return String(s)
            .replace(/\\/g, "\\\\")
            .replace(/"/g, '\\"')
            .replace(/\r/g, "\\r")
            .replace(/\n/g, "\\n");
    }

    function formatIllustratorYear(verStr) {
        if (!verStr) return "AI 2026 Edition";
        var major = parseInt(String(verStr).split(".")[0], 10);
        if (!isNaN(major) && major >= 23) {
            return "Illustrator " + (1996 + major) + " (v" + major + ")";
        }
        return "Illustrator v" + verStr;
    }

    function refreshStatus() {
        Promise.all([
            runBridge(["status"]),
            evalHost("camcut_getDocStatus()")
        ]).then(function (results) {
            var b = results[0];
            var d = results[1];
            if (b && b.ok) {
                applyLanguage(b.langId);
                var s = t();
                if (!b.exeExists) {
                    elValAppState.innerHTML = '<span class="dot err"></span>' + s.missing;
                } else if (b.running) {
                    elValAppState.innerHTML = '<span class="dot ok"></span>' + s.running;
                } else {
                    elValAppState.innerHTML = '<span class="dot warn"></span>' + s.installed;
                }
            }
            if (d && d.ok) {
                var s2 = t();
                elAppVersionBadge.textContent = formatIllustratorYear(d.appVersion);
                if (!d.hasDoc) {
                    elValSelState.textContent = s2.noDoc;
                } else if (d.selCount === 0) {
                    elValSelState.textContent = s2.noSel;
                } else {
                    elValSelState.textContent = s2.selItems(d.selCount, d.markCount);
                }
            }
        });
    }

    function handleSendToPlotter() {
        if (isBusy) return;
        setBusy(true);
        showToast(t().msgWorking, "info", 0);

        var jobPath = getTempJobPath();
        evalHost('camcut_exportJob("' + escapeJsxString(jobPath) + '", true)').then(function (exp) {
            if (!exp || !exp.ok) {
                var msg = (exp && exp.error) || "Export failed.";
                if (exp && exp.code === "NO_SELECTION") msg = t().errNoSelection;
                else if (exp && exp.code === "MULTI_MARK") msg = t().errMultiMark;
                showToast(msg, "err", 5000);
                setBusy(false);
                return;
            }

            if (exp.needsNodeWrite) {
                try {
                    if (!nodeFs) {
                        throw new Error(t().errNoNode);
                    }
                    nodeFs.writeFileSync(jobPath, exp.hpglData || "", "binary");
                } catch (writeErr) {
                    showToast("Failed to write job file: " + (writeErr && writeErr.message ? writeErr.message : String(writeErr)), "err", 6000);
                    setBusy(false);
                    return;
                }
            }

            runBridge(["sendjob", String(exp.markX), String(exp.markY)]).then(function (res) {
                setBusy(false);
                if (!res || !res.ok) {
                    showToast((res && res.error) || t().errStart, "err", 6000);
                } else {
                    showToast(t().msgSent(exp.pathCount, exp.markFound), "ok", 4500);
                }
                refreshStatus();
            });
        });
    }

    function handleAddMark() {
        if (isBusy) return;
        setBusy(true);
        showToast(t().msgWorking, "info", 0);

        evalHost("camcut_checkAddMark()").then(function (chk) {
            if (!chk || !chk.ok) {
                var msg = (chk && chk.error) || t().errNoSelection;
                if (chk && chk.code === "FIND_MARK") msg = t().errFindMark;
                else if (chk && chk.code === "NO_SELECTION") msg = t().errNoSelection;
                showToast(msg, "err", 5000);
                setBusy(false);
                return;
            }

            runBridge(["addmark"]).then(function (res) {
                if (!res || !res.ok) {
                    showToast((res && res.error) || t().errStart, "err", 6000);
                    setBusy(false);
                    refreshStatus();
                    return;
                }
                if (!res.accepted) {
                    showToast(t().msgMarkCancelled, "info", 3000);
                    setBusy(false);
                    refreshStatus();
                    return;
                }
                if (res.qrError) {
                    showToast(res.qrError, "err", 5000);
                }

                var payload = JSON.stringify({
                    config: res.config,
                    qr: res.qr || null,
                    bounds: chk.bounds
                });

                evalHost('camcut_drawMarks("' + escapeJsxString(payload) + '")').then(function (drawRes) {
                    setBusy(false);
                    if (!drawRes || !drawRes.ok) {
                        showToast((drawRes && drawRes.error) || "Failed to draw marks.", "err", 6000);
                    } else {
                        showToast(t().msgMarkAdded, "ok", 4000);
                    }
                    refreshStatus();
                });
            });
        });
    }

    function handleSettings() {
        if (isBusy) return;
        setBusy(true);
        showToast(t().msgWorking, "info", 0);

        runBridge(["settings"]).then(function (res) {
            setBusy(false);
            if (!res || !res.ok) {
                showToast((res && res.error) || t().errStart, "err", 6000);
            } else {
                applyLanguage(res.langId);
                elToast.className = "toast hidden";
            }
            refreshStatus();
        });
    }

    function init() {
        applyTheme();
        csInterface.addEventListener(CSInterface.THEME_COLOR_CHANGED_EVENT, applyTheme);

        elBtnOutput.addEventListener("click", handleSendToPlotter);
        elBtnAddMark.addEventListener("click", handleAddMark);
        elBtnSettings.addEventListener("click", handleSettings);
        elBtnRefresh.addEventListener("click", refreshStatus);

        refreshStatus();
        // Keep selection/app state fresh while user works in Illustrator
        setInterval(function () {
            if (!isBusy) refreshStatus();
        }, 3000);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
