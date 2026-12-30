/*global app, jt, rundata */
/*jslint browser, white, unordered, long */

app.prof = (function () {
    "use strict";

    var mgrs = {};  //container for managers. used for dispatch

    //manager dispatch function string - shorthand for event defs
    function mdfs (mgrfname, ...args) {
        var pstr = app.util.paramstr(args); var fstr;
        mgrfname = mgrfname.split(".");
        fstr = "app.prof.dispatch('" + mgrfname[0] + "','" +
            mgrfname[1] + "'" + pstr + ")";
        if(!pstr.startsWith(",event")) {  //don't return false from event hooks
            fstr = jt.fs(fstr); }
        return fstr;
    }


    mgrs.util = (function () {
    return {
        bookmarkIdentHTML: function (b) {
            return jt.tac2html(
                [["span", {cla:"dsarspan"}, b.ar],
                 " - ",
                 ["span", {cla:"dsabspan"}, b.ab]]); },
        v4f: function (fld) {
            switch(fld) {
            case "cs": return ["Pending", "Listened", "Notable", "Considering",
                               "Searching", "Collected", "Archived"];
            case "bmt": return ["Album","Performance","Song","Other"]; } },
        authdata: function (obj) {
            const acct = app.login.getAuth();
            const authobj = {an:acct.email, at:acct.token};
            var authdat = jt.objdata(authobj);
            if(obj) {
                authdat += "&" + jt.objdata(obj); }
            return authdat; },
        deactivateButton: function (bid) {
            const button = jt.byId(bid);
            if(button) {
                button.disabled = true;
                button.style.opacity = 0.5; }},
        activateButton: function (bid) {
            const button = jt.byId(bid);
            if(button) {
                button.disabled = false;
                button.style.opacity = 1.0; }},
        focus: function (inid) {
            const elem = jt.byId(inid);
            if(elem) {
                elem.focus(); } }
    };  //end mgrs.util returned functions
    }());


    //The friend manager handles adding/removing music friends
    mgrs.frnd = (function () {
        var divid = "notinitialized";
        var fa = null;  //friend account
        var psicbf = null;  //optional post sign-in callback function
        function isFriend (siacc) {
            return (siacc && siacc.musfs && siacc.musfs.length &&
                    siacc.musfs.find((mf) => mf.dsId === fa.dsId)); }
        function friendLinkForAccount () {
            const acc = app.login.getAuth();
            const dftxt = "Add " + fa.digname + " as a Music Friend";
            if(!acc) {  //not signed in
                jt.out(divid, jt.tac2html(
                    ["a", {href:"#addfriend",
                           onclick:mdfs("frnd.requireAccAndRedraw")},
                     dftxt])); }
            else if(fa.dsId === acc.dsId) {  //self
                jt.out(divid, ""); }
            else if(!isFriend(acc)) {
                jt.out(divid, jt.tac2html(
                    ["a", {href:"#addfriend",
                           onclick:mdfs("frnd.modFriend", "add")},
                     dftxt])); }
            else {  //isFriend
                jt.out(divid, jt.tac2html(
                    ["a", {href:"#removefriend",
                           onclick:mdfs("frnd.modFriend", "rem")},
                     "Unfriend " + fa.digname])); } }
        function accountSignInCallback () {
            friendLinkForAccount();
            if(psicbf) {
                psicbf(); } }
    return {
        requireAccAndRedraw: function () {
            mgrs.gen.setRequireAccountFunctions(accountSignInCallback,
                                                accountSignInCallback);
            mgrs.gen.requireAcc(); },
        isCurrentlyFriend: function (siacc) {
            siacc = siacc || app.login.getAuth();
            return isFriend(siacc); },
        modFriend: function (modaction) {
            const actxt = {add:"Adding", rem:"Removing"};
            jt.out(divid, actxt[modaction] + " " + fa.digname + "...");
            setTimeout(function () {
                const actv = {add:"add", rem:"remove"};
                const dat = mgrs.util.authdata({action:actv[modaction],
                                                digname:fa.digname});
                jt.call("POST", app.util.dr("/api/fangrpact"), dat,
                        function (results) {
                            const ua = results[0]; //updated account
                            app.login.dispatch("hsi", "noteUpdatedAccount", ua);
                            friendLinkForAccount();
                            if(psicbf) {
                                psicbf(); } },
                        function (code, errtxt) {
                            jt.out(divid, "api/fangrpact failed " + code +
                                   ": " + errtxt); }); }, 400); },
        initFriendManagement: function (workingdivid, friendAccount, psif) {
            divid = workingdivid;
            fa = friendAccount;
            psicbf = psif;
            friendLinkForAccount(); }
    };  //end mgrs.frnd returned functions
    }());


    //The edit bookmark manager handles adding or updating a bookmark
    mgrs.edb = (function () {
        var bmk = null; var cbfs = null; var edid = "profelemdetdiv";
        function formValInput (fld, itype) {
            const iphs = {
                url:"Link address for bookmark",
                ar:"Artist name",
                ab:"Title of album, performance, or song",
                nt:"First impression? 2nd, 3rd?",
                haf:"Heard about this from (name or site)"};
            const ochs = {
                ar:mdfs("edb.artistChange", "ar") };
            switch(itype) {
            case "string": return jt.tac2html(
                ["input", {type:"text", id:"edbin" + fld, size:30,
                           placeholder:iphs[fld],
                           onchange:(ochs[fld] || null),
                           value:(bmk[fld] || "")}]);
            case "select": return jt.tac2html(
                ["select", {id:fld + "valsel"},
                 mgrs.util.v4f(fld).map((val) =>
                     ["option", {value:val,
                                 selected:jt.toru(val === bmk[fld])},
                      val])]);
            case "text": return jt.tac2html(
                ["textarea", {id:"edbta" + fld, rows:4, cols:34,
                              placeholder:iphs[fld]},
                 (bmk[fld] || "")]); } }
        function formAttrVal (fld, itype, bmk) {
            if(itype === "tstamp" && 
               (!bmk || !bmk.created ||
                (fld === "mod" && bmk.modified.startsWith(bmk.created)))) {
                return ""; }
            const av = {label:fld, input:""};
            if(fld === "url") {
                av.label = jt.tac2html(
                    ["a", {href:bmk.url, onclick:mdfs("edb.openurl")},
                     "URL"]); }
            if(itype === "tstamp") {
                av.input = bmk.created;
                if(fld === "mod") {
                    av.input = bmk.modified; }
                av.input = jt.tac2html(["span", {cla:"edbformtstampspan"},
                                        av.input]); }
            else {
                av.input = formValInput(fld, itype); }
            return jt.tac2html(
                [["div", {cla:"edbformattrdiv"}, av.label],
                 ["div", {cla:"edbformvalindiv"}, av.input]]); }
        function formline (content) {
            return ["div", {cla:"edbformlinediv"}, content]; }
        function readFormFieldValues () {
            bmk.url = jt.byId("edbinurl").value;
            bmk.bmt = jt.byId("bmtvalsel").value;
            bmk.cs = jt.byId("csvalsel").value;
            bmk.ar = jt.byId("edbinar").value;
            bmk.ab = jt.byId("edbinab").value;
            bmk.nt = jt.byId("edbtant").value;
            bmk.haf = jt.byId("edbinhaf").value; }
        function verifyFields () {
            var errs = [];
            const digacc = app.login.getAuth();
            if(!digacc) {
                errs.push({a:"aid", e:"Sign In to Save"}); }
            else {
                bmk.aid = digacc.dsId; }
            if(!bmk.url) {
                errs.push({a:"url", e:"URL required"}); }
            if(!mgrs.util.v4f("bmt").includes(bmk.bmt)) {
                errs.push({a:"bmt", e:"Invalid bookmark type"}); }
            if(!mgrs.util.v4f("cs").includes(bmk.cs)) {
                errs.push({a:"cs", e:"Invalid collection status value"}); }
            if(!bmk.ar.trim()) {
                errs.push({a:"ar", e:"Artist name required"}); }
            if(!bmk.ab.trim()) {
                errs.push({a:"ab", e:"Identifying title needed"}); }
            return errs; }
        function updateAndEnd (po) {  //params object.  bmk ready to save
            jt.out("edbformactmsgdiv", po.waitmsg);
            po.btids.forEach(function (btid) { 
                mgrs.util.deactivateButton(btid); });
            setTimeout(function () {  //reflect the display updates first
                const dat = mgrs.util.authdata(bmk);
                jt.call("POST", app.util.dr("/api/updbmrk"), dat,
                        function (bkmks) {
                            bmk = bkmks[0];
                            jt.out("edbformactmsgdiv", po.okmsg);
                            po.btids.forEach(function (btid) {
                                mgrs.util.activateButton(btid); });
                            setTimeout(cbfs.donesave, 500); },
                        function (code, errtxt) {
                            mgrs.util.activateButton("edbsaveb");
                            jt.out("edbformactmsgdiv", po.failpre + " " + code +
                                   ": " + errtxt); }); }, 100); }
    return {
        openurl: function () {
            const url = jt.byId("edbinurl").value;
            window.open(url);
            return false; },
        bmkshtxt: function (b) {
            return [b.url,
                    "type: " + b.bmt + ",  stat: " + b.cs,
                    b.ar,
                    b.ab,
                    b.nt].join("\n"); },
        share: function () {
            const sdivid = "edbformtopmsgdiv";
            if(!bmk.dsId) {
                jt.out("edbformtopmsgdiv", "Save bookmark before sharing"); }
            else {
                app.svc.copyToClipboard(
                    mgrs.edb.bmkshtxt(bmk),
                    function () {
                        jt.out(sdivid, "Bookmark copied to clipboard."); },
                    function () {
                        jt.out(sdivid, "Bookmark text copy failed."); }); }
            setTimeout(function () {
                jt.out(sdivid, ""); }, 3800); },
        artistChange: function (fld) {
            const input = jt.byId("edbin" + fld);
            cbfs.archg(fld, input.value); },
        cancel: function () {
            jt.out(edid, "");
            if(cbfs.donecancel) {
                cbfs.donecancel(); } },
        rmbkmk: function () {
            jt.out("edbformactmsgdiv", "Delete bookmark?");
            jt.out("edbformbuttonsdiv", jt.tac2html(
                [["button", {type:"button", id:"edbdelcancelb",
                             onclick:mdfs("edb.editBookmark")}, "Cancel"],
                 ["button", {type:"button", id:"edbdelconfb",
                             onclick:mdfs("edb.rmbkconf")}, "Delete"]])); },
        rmbkconf: function () {
            bmk.cs = "Deleted";
            updateAndEnd({waitmsg:"Deleting...", okmsg:"Deleted.",
                          failpre:"Delete failed",
                          btids:["edbsaveb", "edbdelcancelb"]}); },
        save: function () {
            readFormFieldValues();
            const errs = verifyFields();
            if(errs.length) {
                return jt.out("edbformactmsgdiv", jt.tac2html(errs.map((e) =>
                    ["div", {cla:"edbformfielderrline"}, e.e]))); }
            updateAndEnd({waitmsg:"Saving...", okmsg:"Saved.",
                          failpre:"Save failed",
                          btids:["edbdeleteb", "edbsaveb"]}); },
        editBookmark: function (bookmark, cbfo, editformdiv) {
            bmk = bookmark;
            cbfs = cbfo || {archg:mgrs.bks.setHeaderFieldValue,
                            donesave:mgrs.bks.initialize};
            edid = editformdiv || edid;
            jt.out(edid, jt.tac2html(
                ["div", {id:"edbform"},
                 [["div", {id:"edbformtopdiv"},
                   [["div", {id:"edbformtitlediv"}, "Edit Bookmark"],
                    ["div", {id:"edbformsharediv"},
                     ["a", {href:"#share", onclick:mdfs("edb.share")},
                      ["img", {cla:"featureico", id:"shareicoimg",
                               src:app.util.dr("img/share.png")}]]],
                    ["div", {id:"edbformtopmsgdiv"}],
                    ["div", {id:"edbformxdiv"},
                     ["a", {href:"#close", onclick:mdfs("edb.cancel")}, "X"]]]],
                  formline(formAttrVal("url", "string", bmk)),
                  formline([formAttrVal("bmt", "select"),
                            formAttrVal("cs", "select")]),
                  formline(formAttrVal("ar", "string")),
                  formline(formAttrVal("ab", "string")),
                  formline(formAttrVal("nt", "text")),
                  formline(formAttrVal("haf", "string")),
                  formline(formAttrVal("cre", "tstamp", bmk)),
                  formline(formAttrVal("mod", "tstamp", bmk)),
                  ["div", {id:"edbformactionsdiv"},
                   [["div", {id:"edbformactmsgdiv"}],
                    ["div", {id:"edbformbuttonsdiv", cla:"dlgbuttonsdiv"},
                     [["button", {type:"button", id:"edbdeleteb",
                                  onclick:mdfs("edb.rmbkmk")}, "Delete"],
                      ["button", {type:"button", id:"edbsaveb",
                                  onclick:mdfs("edb.save")}, "Save"]]]]]]]));
            if(!bmk.dsId) {
                mgrs.util.deactivateButton("edbdeleteb");
                jt.byId("shareicoimg").style.opacity = 0.5; }
            setTimeout(function () {
                mgrs.util.focus("edbinurl"); }, 50); }
    };  //end mgrs.edb returned functions
    }());


    //The bookmarks manager handles the interface for your bookmarks.
    mgrs.bks = (function () {
        const dst = {  //runtime display state
            hfs:{  //header field definitions
                sortord:{t:"toggle", vi:0, vs:["recent", "oldest"],
                         tdc:"bmfldnowrap", bmkfld:"modified",
                         vdf:(v) => jt.tac2html(
                             ["span", {cla:"bmfmodspan"},
                              v.slice(0,16).replace("T", "&nbsp;")])},
                cs:{t:"select", vi:0, vs:["collstat", ...mgrs.util.v4f("cs")],
                    tdc:"bmfldcentertd"},
                bmt:{t:"select", vi:0, vs:["type", ...mgrs.util.v4f("bmt")],
                     tdc:"bmfldcentertd"},
                ar:{t:"search", val:"", lab:"artist"},
                ab:{t:"search", val:"", lab:"title"}},
            fbks:{}}; //fetched bookmarks by fetch key
        function hfval (hfld) {
            var val = "unknown";
            const fldat = dst.hfs[hfld];
            if(fldat.t !== "search") {
                val = fldat.vs[fldat.vi]; }
            else {
                val = fldat.val || fldat.lab; }
            return val; }
        function fetchKey () {
            return Object.keys(dst.hfs).map((k) => hfval(k)).join(""); }
        function bkrowStyle (bmk) {
            switch(bmk.cs) {
                case "Collected": return "background-color:#f6ee9f";  //yellow
                case "Considering": return "background-color:#9ff6c1"; //green;
                case "Notable": return "background-color:#9feaf6";     //blue;
                default: return ""; } }
        function getTSVDataURI () {
            var tsv;  //tab separated values for spreadsheet use
            const bookmarks = dst.fbks[fetchKey()];
            if(!bookmarks) { return; }  //display not initialized yet
            const flds = ["modified","cs","bmt","ar","ab","nt","url","haf"];
            tsv = flds.join("\t") + "\n";
            bookmarks.forEach(function (bmk) {
                flds.forEach(function (fld) {
                    tsv += bmk[fld].replace(/[\t\n]/g, " ") + "\t"; });
                tsv += "\n"; });
            return "data:text/html;charset=utf-8," + jt.enc(tsv); }
        function makeTabularDisplay (ctrs) {  //redraw matched header/content
            jt.out("profcontdispdiv", jt.tac2html(
                [["div", {cla:"profsectiontitlediv"},
                  ["Bookmarks",
                   ["a", {href:getTSVDataURI(),
                          download:"DiggerHubBookmarks.tsv"},
                    ["img", {src:app.util.dr("img/download.png"),
                             cla:"featureico"}]],
                   ["a", {href:"#addbookmark", id:"addbookmarklink",
                          onclick:mdfs("bks.showDetails", -1)},
                    ["img", {src:app.util.dr("img/plusbutton.png"),
                             cla:"featureico"}]]]],
                 ["table", {id:"profbktable"},
                  [["tr", {id:"profbktableheadertr"},
                    Object.keys(dst.hfs).map((fnm) =>
                        ["td", {id:fnm + "htd", cla:"bmhtd",
                                onclick:mdfs("bks.headerFieldClick", fnm)},
                         hfval(fnm)])],
                   ...ctrs]]])); }  //content table rows
        function displayBookmarks () {  //redraw header row to ensure data match
            Object.keys(dst.hfs).forEach(function (fk) {
                const fd = dst.hfs[fk];
                fd.bmkfld = fd.bmkfld || fk;
                fd.tdc = fd.tdc || "bmfldtd";
                fd.vdf = fd.vdf || function(v) { return jt.tac2html(
                    ["span", {cla:"bmf" + fk + "span"}, v]); }; });
            const bookmarks = dst.fbks[fetchKey()]
                  .filter((b) => b.cs !== "Deleted");  //in case cached
            makeTabularDisplay(bookmarks.map((bmk, idx) =>
                ["tr", {id:"bktr" + bmk.dsId, cla:"clickabletr",
                        onclick:mdfs("bks.showDetails", idx),
                        style:bkrowStyle(bmk)},
                  jt.tac2html(Object.keys(dst.hfs).map((fk) =>
                     ["td", {cla:dst.hfs[fk].tdc},
                      dst.hfs[fk].vdf(bmk[dst.hfs[fk].bmkfld])]))])); }
        function dispErr (txt) {
            makeTabularDisplay(
                [["tr", ["td", {colspan:Object.keys(dst.hfs).length,
                                id:"bmkerrtd"},
                         txt]]]); }
        function prepareDisplay (digname) {
            if(digname) {
                jt.out("profnamespan", jt.tac2html(
                    ["a", {href:app.util.dr("/listener/" + digname)},
                     digname]));
                jt.out("profeditbspan", ""); }
            dispErr(""); }
        function fetchAndDisplayBookmarks () {
            const acct = app.login.getAuth();
            prepareDisplay(acct.digname);
            if(dst.fbks[fetchKey()]) {
                if(!dst.fbks[fetchKey()].length) {
                    return dispErr("No bookmarks found"); }
                return displayBookmarks(); }
            const data = {an:acct.email, at:acct.token};
            Object.keys(dst.hfs).forEach(function (fnm) {
                const fldat = dst.hfs[fnm];
                if(fldat.t === "toggle") {
                    data[fnm] = fldat.vs[fldat.vi]; }
                else if(fldat.t === "select" && fldat.vi > 0) {
                    data[fnm] = fldat.vs[fldat.vi]; }
                else if(fldat.t === "search" && fldat.val) {
                    data[fnm] = fldat.val; } });
            const url = app.util.cb(app.util.dr("/api/bmrkfetch"), data);
            jt.call("GET", url, null,
                    function (bms) {
                        dst.fbks[fetchKey()] = bms;
                        if(!bms.length) {
                            return dispErr("No bookmarks found"); }
                        displayBookmarks(); },
                    function (code, errtxt) {
                        dispErr("Fetch error " + code + ": " + errtxt); }); }
    return {
        setHeaderFieldValue: function (fld, val) {
            dst.hfs[fld].val = val;
            fetchAndDisplayBookmarks(); },
        headerFieldClick: function (fnm) {
            var iref;
            const fldat = dst.hfs[fnm];
            jt.log("bks.headerFieldClick " + fnm);
            switch(fldat.t) {
            case "toggle":
                fldat.vi = (fldat.vi? 0 : 1);
                return fetchAndDisplayBookmarks();
            case "select":
                iref = jt.byId(fnm + "sel");
                if(!iref) {
                    return jt.out(fnm + "htd", jt.tac2html(
                        ["select", {id:fnm + "sel"},
                         fldat.vs.map((val, idx) =>
                             ["option", {value:(idx? val : ""),
                                         selected:jt.toru(idx === fldat.vi),
                                         onchange:mdfs("bks.headerFieldClick",
                                                       fnm)},
                              val])])); }
                else {  //have selection
                    if(fldat.vi === iref.selectedIndex) {
                        return; }  //ignore non-change call
                    fldat.vi = iref.selectedIndex;
                    return fetchAndDisplayBookmarks(); }
            case "search":  //laggy UI, but have to hit the db each time
                iref = jt.byId(fnm + "srchin");
                if(!iref) {
                    jt.out(fnm + "htd", jt.tac2html(
                        ["input", {type:"text", placeholder:"re-query " + fnm,
                                   id:fnm + "srchin", size:16}]));
                    fldat.wiv = "";  //working input value
                    fldat.wvsc = 0;  //working value stability count
                    mgrs.util.focus(fnm + "srchin");
                    fldat.tmo = setTimeout(function () {
                        mgrs.util.focus(fnm + "srchin");
                        mgrs.bks.headerFieldClick(fnm); }, 800); }
                else {  //have field value filter input
                    iref = jt.byId(fnm + "srchin").value;
                    if(iref !== fldat.wiv) {  //input value has changed
                        fldat.wiv = iref;
                        fldat.wvsc = 0;
                        fldat.tmo = setTimeout(function () {
                            mgrs.bks.headerFieldClick(fnm); }, 800); }
                    else {  //input value unchanged
                        if(fldat.wvsc >= 3) {
                            fldat.val = fldat.wiv;
                            clearTimeout(fldat.tmo);  //just in case
                            fetchAndDisplayBookmarks(); }
                        else {  //still waiting
                            fldat.wvsc += 1;
                            fldat.tmo = setTimeout(function () {
                                mgrs.bks.headerFieldClick(fnm); }, 800); } } }
                break; } },
        showDetails: function (bmidx) {
            var bmk = {};
            if(bmidx >= 0) {
                bmk = dst.fbks[fetchKey()][bmidx]; }
            mgrs.edb.editBookmark(bmk); },
        initialize: function () {
            jt.out("profnamespan", "Bookmarks");
            mgrs.gen.setRequireAccountFunctions(
                fetchAndDisplayBookmarks,
                fetchAndDisplayBookmarks);
            jt.out("profelemdetdiv", "");
            jt.out("profcontdispdiv", "");
            jt.out("addfrienddiv", "");
            dst.fbks = {};
            prepareDisplay();
            mgrs.gen.requireAcc(); }
    };  //end mgrs.bks returned functions
    }());


    //The home mgr displays the listener main home page contents, using the
    //server provided data.  More detailed access to any user's song data
    //requires authentication and authorization.
    mgrs.home = (function () {
        const dst = {  //display state
            sord:"best", slen:5, slentoga:"more...",
            bord:"best", blen:5, blentoga:"more..."};
        function displaySongs () {
            if(!rundata.songs || !rundata.songs.length) {
                return jt.out("songsdiv", "No recent songs"); }
            const songs = dst.songs.slice(0, dst.slen);
            jt.out("songsdiv", jt.tac2html(
                ["ul", {cla:"wt20list"}, songs.map((s) =>
                    ["li",
                     ["span", {id:"wtidspan" + s.dsId},
                      app.login.dispatch("rpt", "songDispHTML", s)]])]));
            jt.out("sgordiv", jt.tac2html(
                ["a", {href:"#" + (dst.sord === "best"? "recent" : "best"),
                       onclick:(dst.sord === "best"? mdfs("home.byRecent") :
                                                     mdfs("home.byBest"))},
                 (dst.sord === "best"? "Top" : "Recent")]));
            jt.out("sgqtdiv", jt.tac2html(
                ["a", {href:"#more",
                       onclick:mdfs("home.toglen", "slen", "slentoga")},
                 dst.slen])); }
        function bookmarkDetailsDisplayHTML(bmk) {
            var haf = "";
            if(bmk.haf) {
                haf = "Heard about from " + bmk.haf; }
            return jt.tac2html(
                [["div", {cla:"bmkdetcontdiv", id:"bmkdetcontdiv" + bmk.dsId},
                  [["div", {cla:"bmkdetar"}, bmk.ar],
                   ["div", {cla:"bmkdettabdiv"},
                    [["span", {cla:"bmkdettype"}, bmk.bmt + ": "],
                     ["span", {cla:"bmkdetaburl"},
                      ["a", {href:bmk.url,
                             onclick:"window.open('" + bmk.url +
                                     "');return false"},
                       ["span", {cla:"bmkdetaburlspan"},
                        bmk.ab]]]]],
                   ["div", {cla:"bmkdetcshafdiv"},
                    [["span", {cla:"bmkdetcs"}, bmk.cs],
                     ["span", {cla:"bmkdethaf"}, haf]]],
                   ["div", {cla:"bmkdetnt"}, bmk.nt]]],
                 ["div", {cla:"bmkdetcopydiv"},
                  [["button", {type:"button", id:"bmk2clipb",
                               onclick:mdfs("home.copyBmkToClipboard",
                                            bmk.dsId)},
                    "Copy to Clipboard"],
                   ["span", {id:"copystatspan" + bmk.dsId}]]]]); }
        function displayBookmarks () {
            if(!rundata.bkmks || !rundata.bkmks.length) {
                return jt.out("bkmksdiv", "No recent bookmarks"); }
            const bmks = dst.bkmks.slice(0, dst.blen);
            jt.out("bkmksdiv", jt.tac2html(
                ["ul", {cla:"bmrklist"}, bmks.map((b) =>
                    ["li",
                     [["span", b.cs],
                      ["a", {href:"?b=" + b.dsId, 
                             onclick:mdfs("home.togbdet", "bdetdiv" + b.dsId)},
                       mgrs.util.bookmarkIdentHTML(b)],
                      ["div", {id:"bdetdiv" + b.dsId, cla:"bdetdiv",
                               style:"display:none"},
                       bookmarkDetailsDisplayHTML(b)]]])]));
            if(bmks[0].cs === "Requested") {
                mgrs.home.togbdet("bdetdiv" + bmks[0].dsId); }
            jt.out("bmordiv", jt.tac2html(
                ["a", {href:"#" + (dst.bord === "best"? "recent" : "best"),
                          onclick:(dst.bord === "best"? mdfs("home.byMod") :
                                                        mdfs("home.byCons"))},
                 (dst.bord === "best"? "Top" : "Recent")]));
            jt.out("bmqtdiv", jt.tac2html(
                ["a", {href:"#more",
                       onclick:mdfs("home.toglen", "blen", "blentoga")},
                 dst.blen])); }
        function wt20Content () {
            const tsi = {  //top songs info
                daynames:["Sunday", "Monday", "Tuesday", "Wednesday",
                          "Thursday", "Friday", "Saturday"],
                daynum:1,  //default to Monday
                sendday:"Default",
                sendon:jt.saferef(rundata, "acct.?settings.?sumact.?sendon"),
                sent:jt.saferef(rundata, "acct.?settings.?sumact.?lastsend")};
            if(tsi.sendon) {
                tsi.daynum = tsi.daynames.indexOf(tsi.sendon);
                if(tsi.daynum < 0 || tsi.daynum > 6) {
                    tsi.daynum = 1; }
                else {
                    tsi.sendday = tsi.daynames[tsi.daynum]; } }
            tsi.xsnd = new Date();
            tsi.diffdays = tsi.xsnd.getDay() - tsi.daynum;
            if(tsi.diffdays < 0) {  //future day. need to wrap back around
                tsi.diffdays = 7 + tsi.diffdays; }
            tsi.xsnd.setDate(tsi.xsnd.getDate() - tsi.diffdays);
            tsi.xsnd = new Date(tsi.xsnd.getTime() -
                                tsi.xsnd.getTimezoneOffset() * 60000);
            tsi.xsnd = tsi.xsnd.toISOString().slice(0, 10);
            dst.wt20ts = tsi.xsnd;
            tsi.html = "<!-- sendday:" + tsi.sendday + ", xsnd:" + tsi.xsnd +
                " -->\n";
            if(tsi.sent) {
                const url = app.util.dr("/plink/wt20/" + rundata.acct.digname +
                                        "/" + tsi.sent.slice(0, 10));
                tsi.html += jt.tac2html(
                    ["a", {href:url,
                           onclick:"window.open('" + url + "');return false"},
                     ["span", {id:"lpgwt20linkspan"},
                      ["Best of the week",
                       ["img", {src:app.util.dr("img/rtnwlink.png"),
                                cla:"ico20"}]]]]); }
            return tsi.html; }
        function songdethtml (s) {
            const eavs = app.player.dispatch("cmt", "elal2txtvals", s);
            return jt.tac2html(
                [["a", {href:"#search",
                        onclick:"window.open('" +
                                mgrs.home.songSearchURL(s.ti, s.ar) +
                                "');return false"},
                  [["div", {id:"pititlediv"}, s.ti],
                   ["div", {id:"piartistdiv"}, s.ar],
                   ["div", {id:"pialbumdiv"}, s.ab]]],
                 ["div", {id:"picommentdiv"},
                  app.player.dispatch("cmt", "cleanCommentText", s.nt)],
                 ["div", {id:"piimprdiv"},
                  [Object.keys(eavs).map((k) =>
                      ["div", {cla:"profitemattrvaldiv"},
                       [["span", {cla:"piattrspan"}, eavs[k].pn + ":"],
                        ["span", {cla:"pivalspan"}, eavs[k].val]]])]],
                 ["div", {id:"pikwdsdiv"}, s.kws.csvarray().join(", ")]]); }
        function bkmkdethtml (b) {
            return jt.tac2html(
                [["div", {id:"piurldiv"},
                  ["a", {href:b.url,
                         onclick:"window.open('" + b.url + "');return false"},
                   b.url]],
                 ["div", {id:"piimprdiv"},
                  [["div", {cla:"profitemattrvaldiv"},
                    [["span", {cla:"piattrspan"}, "type:"],
                     ["span", {cla:"pivalspan"}, b.bmt]]],
                   ["div", {cla:"profitemattrvaldiv"},
                    [["span", {cla:"piattrspan"}, "stat:"],
                     ["span", {cla:"pivalspan"}, b.cs]]]]],
                 ["div", {id:"piartistdiv"}, b.ar],
                 ["div", {id:"pititlediv"}, b.ab],
                 ["div", {id:"picommentdiv"}, b.nt],
                 ["div", {id:"pikwdsdiv"}, b.haf]]); }
        function updateDiggerCollabLink () {
            jt.out("profcontdisptoplinediv", "");
            if(mgrs.frnd.isCurrentlyFriend()) {
                //PENDING: Link to open the Digger app if installed on mobile
                jt.out("profcontdisptoplinediv", "Collaborate with " +
                       rundata.acct.digname + " on Digger"); } }
        function homepageAccountInfoChange () {
            const auth = app.login.getAuth();
            if(!auth) { //not signed in, no params or cookie, nothing.
                jt.out("visitoractionpromptdiv", jt.tac2html(
                    ["a", {href:"#login",
                           onclick:mdfs("home.showAccMgmt", "signin")},
                     "Sign In or Join"]));
                return; }
            const acct = app.top.dispatch("aaa", "getAccount");
            if(!acct) {  //still fetching account info
                return jt.log("homepageAccountInfoChange no acct"); }
            if(acct.digname !== rundata.acct.digname) {
                mgrs.frnd.initFriendManagement("visitoractionpromptdiv",
                                               rundata.acct,
                                               updateDiggerCollabLink);
                return; }
            //signed in on own listener page
            jt.out("visitoractionpromptdiv", "");
            jt.out("profeditbspan", jt.tac2html(
                ["a", {href:"#acctactions",
                       onclick:mdfs("home.showAccMgmt", "acctedit")},
                 ["img", {src:app.util.dr("img/edit.png"), cla:"ico20"}]]));
            jt.out("profbkmkaccessdiv", jt.tac2html(
                ["a", {href:"#update", onclick:mdfs("bks.initialize")},
                 ["img", {src:app.util.dr("img/edit.png"), cla:"ico20"}]]));
            const url = window.location.href;
            if(url.endsWith("#resetpassword")) {
                window.history.replaceState({}, document.title,
                                            url.slice(0, url.indexOf("#")));
                mgrs.home.showAccMgmt("resetpassword"); } }
    return {
        songSearchURL: function (t1, t2) {  //primary search term, secondary
            var txt = t1 + " " + t2;  //e.g. title artist
            return "https://duckduckgo.com/?q=" + jt.escq(jt.enc(txt)); },
        toglen: function (lenfld, togafld) {
            if(dst[lenfld] === 5) {
                dst[lenfld] = 20;
                dst[togafld] = "less..."; }
            else {
                dst[lenfld] = 5;
                dst[togafld] = "more..."; }
            displaySongs();
            displayBookmarks(); },
        byRecent: function () {
            dst.sord = "recent";
            dst.songs = rundata.songs;
            displaySongs(); },
        byBest: function () {
            dst.sord = "best";  //songs since wt20 have display priority
            dst.songs = rundata.songs.filter(
                (s) => s.modified >= dst.wt20ts && s.rv > 7)  //>= 3.5 stars
                .sort((a, b) => ((b.rv - a.rv) ||
                                 b.modified.localeCompare(a.modified)));
            const rest = rundata.songs.filter((s) => s.modified < dst.wt20ts)
                .sort((a, b) => ((b.rv - a.rv) ||
                                 b.modified.localeCompare(a.modified)));
            dst.songs = dst.songs.concat(rest);
            displaySongs(); },
        byMod: function () {
            dst.bord = "recent";
            dst.bkmks = rundata.bkmks;
            displayBookmarks(); },
        byCons: function () {
            dst.bord = "best";
            const pcs = ["Deleted", "Archived", "Pending", "Listened",
                         "Notable", "Considering", "Collected", "Requested"];
            dst.bkmks = rundata.bkmks.slice().sort((a, b) =>
                (pcs.indexOf(b.cs) - pcs.indexOf(a.cs) ||
                 b.modified.localeCompare(a.modified)));
            displayBookmarks(); },
        togbdet: function (divid) {
            const div = jt.byId(divid);
            if(div) {
                if(div.style.display === "none") {
                    div.style.display = "block"; }
                else {
                    div.style.display = "none"; } } },
        copyBmkToClipboard: function (dsId) {
            const statspanid = "copystatspan" + dsId;
            const div = jt.byId("bmkdetcontdiv" + dsId);
            app.svc.copyToClipboard(div.innerText,
                function () {
                    jt.out(statspanid, "Details copied to clipboard."); },
                function () {
                    jt.out(statspanid, "Clipboard copy failed."); }); },
        closedet: function () {
            jt.out("profelemdetdiv", ""); },
        itemdet: function (fld, idx) {
            jt.out("profelemdetdiv", jt.tac2html(
                ["div", {id:"profelemdetcontdiv"},
                 [["div", {id:"profelemitemdetdiv"},
                   (fld === "songs"? songdethtml(dst.songs[idx])
                                   : bkmkdethtml(dst.bkmks[idx]))],
                  ["div", {id:"profelemitemsharediv"},
                   ["a", {href:"#share",
                          onclick:mdfs("home.itemshare", fld, idx)},
                    ["img", {cla:"featureico", id:"shareicoimg",
                             src:app.util.dr("img/share.png")}]]],
                  ["div", {id:"profelemdetxdiv"},
                   ["a", {href:"#close", onclick:mdfs("home.closedet")},
                    "X"]]]])); },
        itemshare: function (fld, idx) {
            var txt = "";
            const de = dst[fld][idx];
            const sdivid = "profelemitemsharediv";
            switch(fld) {
            case "songs":
                txt = app.player.dispatch("cmt", "clipboardTextForSong", de);
                break;
            case "bkmks":
                txt = mgrs.edb.bmkshtxt(de);
                break; }
            app.svc.copyToClipboard(txt,
                function () {
                    jt.out(sdivid, "Details copied to clipboard."); },
                function () {
                    jt.out(sdivid, "Clipboard copy failed."); }); },
        showAccMgmt: function (action) {
            if(action === "signin") {
                app.login.dispatch("hua", "registerPostSignInCBF",
                                   mgrs.home.showAccMgmt);
                jt.out("visitoractionpromptdiv", "");
                jt.byId("profacctmgmtdiv").style.display = "block"; }
            else if(!action) { //just signed in
                jt.byId("profacctmgmtdiv").style.display = "none"; }
            else if(action === "acctedit") {
                const pamdiv = jt.byId("profacctmgmtdiv");
                if(pamdiv.style.display === "block") {
                    pamdiv.style.display = "none"; }
                else {
                    pamdiv.style.display = "block"; } }
            else if(action === "resetpassword") {
                jt.byId("profacctmgmtdiv").style.display = "block";
                app.top.dispatch("afg", "accountFanGroup",
                                 "personal", 1); } }, //change password
        wt20init: function (songs) {  //called from login.rpt.initialize
            dst.songs = songs; },
        initialize: function () {
            app.top.dispatch("hcu", "deserializeAccount", rundata.acct);
            if(rundata.bkmks && rundata.bkmks.length) {
                rundata.bkmks = rundata.bkmks.filter((b) =>
                    b.cs !== "Deleted"); }  //in case cached
            jt.out("profnamespan", rundata.acct.digname);
            jt.out("profcontdispdiv", jt.tac2html(
                [["div", {id:"profcontdisptoplinediv"}],
                 ["div", {id:"visitoractionpromptdiv"}],
                 ["div", {id:"profacctmgmtdiv", style:"display:none"}],
                 ["div", {cla:"profsectionhdrdiv"},
                  [["div", {cla:"psdordiv", id:"sgordiv"}, ""], //e.g. "Top"
                   ["div", {cla:"psdqtdiv", id:"sgqtdiv"}, ""], //e.g. 5
                   ["div", {cla:"profsectiontitlediv"}, 
                    ["Songs",
                     ["div", {id:"profmuwkdiv"}, wt20Content()]]]]],
                 ["div", {id:"songsdiv"}],
                 ["div", {cla:"profsectionhdrdiv"},
                  [["div", {cla:"psdordiv", id:"bmordiv"}, ""], //e.g. "Top"
                   ["div", {cla:"psdqtdiv", id:"bmqtdiv"}, ""], //e.g. 5
                   ["div", {cla:"profsectiontitlediv"},
                    ["Bookmarks",
                     ["div", {id:"profbkmkaccessdiv"}]]]]],
                 ["div", {id:"bkmksdiv"}]]));
            mgrs.home.byBest();  //display songs
            mgrs.home.byCons();  //display bookmarks
            app.login.dispatch("hua", "initDisplay", "profacctmgmtdiv");
            app.login.dispatch("hua", "registerPostSignInCBF",
                               homepageAccountInfoChange);
            app.pdat.addApresDataNotificationTask("homepageAccountInfoChange",
                                                  homepageAccountInfoChange); }
    };  //end mgrs.home returned functions
    }());


    //The general manager handles top level page setup and actions
    mgrs.gen = (function () {
        const rafs = {  //require account functions
            haf: function () {
                jt.log("prof.rafs have account function default message"); },
            psf: function () {
                jt.log("prof.rafs post signin function default message"); }};
    return {
        setRequireAccountFunctions: function(haf, psf) {
            rafs.haf = haf;
            rafs.psf = psf; },
        requireAcc: function () {
            const acc = app.login.getAuth();
            if(!acc) {
                const siid = "hubaccountcontentdiv";
                jt.byId(siid).style.display = "block";
                app.login.dispatch("hsi", "signIn", siid, function (siacc) {
                    app.login.dispatch("ap", "save", siacc);
                    jt.byId(siid).style.display = "none";
                    rafs.psf(); });
                const emailin = jt.byId("emailin");
                if(emailin) {
                    emailin.focus(); } }
            else { //have account
                rafs.haf(); } },
        initialize: function () {
            if(!rundata) {
                return jt.out("reptbodydiv",
                              "Data currently unavailable, try again later"); }
            jt.out("reportinnercontentdiv", jt.tac2html(
                [["div", {id:"proftitlelinediv"},
                  [["div", {id:"overnametextdiv"},
                    "Recent listening from"],
                   ["span", {id:"profnamespan"}],
                   ["span", {id:"profeditbspan"}]]],
                 ["div", {id:"hubaccountcontentdiv", cla:"boxedcontentdiv",
                          style:"display:none"}],
                 ["div", {id:"profcontentdiv"},
                  [["div", {id:"profcontdispdiv"}],
                   ["div", {id:"profelemdetdiv"}]]]]));
            app.top.dispatch("aaa", "initialize");
            app.top.dispatch("afg", "runOutsideApp", "hubaccountcontentdiv");
            if(app.startPath.startsWith("/listener")) {
                mgrs.home.initialize(); }
            else if(app.startPath.startsWith("/bookmarks")) {
                mgrs.bks.initialize(); } }
    };  //end mgrs.gen returned functions
    }());


return {
    init: function () { mgrs.gen.initialize(); },
    dispatch: function (mgrname, fname, ...args) {
        return mgrs[mgrname][fname].apply(app.login, args); }
};  //end of returned functions
}());
