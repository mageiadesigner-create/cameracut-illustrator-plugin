/*
 * Minimal Adobe CEP CSInterface helper (CEP 9 - CEP 12+ / Illustrator 2019 - 2026+)
 */
(function (global) {
    "use strict";

    var SystemPath = {
        USER_DATA: "userData",
        COMMON_FILES: "commonFiles",
        MY_DOCUMENTS: "myDocuments",
        APPLICATION: "application",
        EXTENSION: "extension",
        HOST_APPLICATION: "hostApplication"
    };

    function CSInterface() {
        this.hostEnvironment = null;
        try {
            if (global.__adobe_cep__ && global.__adobe_cep__.getHostEnvironment) {
                this.hostEnvironment = JSON.parse(global.__adobe_cep__.getHostEnvironment());
            }
        } catch (e) {
            this.hostEnvironment = null;
        }
    }

    CSInterface.THEME_COLOR_CHANGED_EVENT = "com.adobe.csxs.events.ThemeColorChanged";

    CSInterface.prototype.getHostEnvironment = function () {
        try {
            if (global.__adobe_cep__ && global.__adobe_cep__.getHostEnvironment) {
                this.hostEnvironment = JSON.parse(global.__adobe_cep__.getHostEnvironment());
            }
        } catch (e) {}
        return this.hostEnvironment;
    };

    CSInterface.prototype.evalScript = function (script, callback) {
        if (!callback) {
            callback = function () {};
        }
        if (global.__adobe_cep__ && global.__adobe_cep__.evalScript) {
            global.__adobe_cep__.evalScript(script, callback);
        } else {
            callback('{"ok":false,"error":"CEP host runtime not available."}');
        }
    };

    CSInterface.prototype.getSystemPath = function (pathType) {
        if (!global.__adobe_cep__ || !global.__adobe_cep__.getSystemPath) {
            return "";
        }
        var path = decodeURI(global.__adobe_cep__.getSystemPath(pathType));
        if (navigator.platform.indexOf("Win") !== -1) {
            path = path.replace(/^file:\/\/\//i, "").replace(/\//g, "\\");
        } else {
            path = path.replace(/^file:\/\//i, "");
        }
        return path;
    };

    CSInterface.prototype.addEventListener = function (type, listener, obj) {
        if (global.__adobe_cep__ && global.__adobe_cep__.addEventListener) {
            global.__adobe_cep__.addEventListener(type, listener, obj);
        }
    };

    CSInterface.prototype.removeEventListener = function (type, listener, obj) {
        if (global.__adobe_cep__ && global.__adobe_cep__.removeEventListener) {
            global.__adobe_cep__.removeEventListener(type, listener, obj);
        }
    };

    global.SystemPath = SystemPath;
    global.CSInterface = CSInterface;
})(window);
