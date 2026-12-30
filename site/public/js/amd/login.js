/*global app, jt, rundata, colorAdjWk, DOMParser */
/*jslint browser, white, unordered, long */

app.login = (function () {
    "use strict";

    var authobj = null;  //basically the DigAcc, but may skip some fields
    var mgrs = {};  //container for managers. used for dispatch


    //manager dispatch function string - shorthand for event defs
    function mdfs (mgrfname, ...args) {
        var pstr = app.util.paramstr(args); var fstr;
        mgrfname = mgrfname.split(".");
        fstr = "app.login.dispatch('" + mgrfname[0] + "','" +
            mgrfname[1] + "'" + pstr + ")";
        if(!pstr.startsWith(",event")) {  //don't return false from event hooks
            fstr = jt.fs(fstr); }
        return fstr;
    }


    //The authentication persistence manager handles cookies.  Could use 
    //window.localStorage except that is insecure it and can fail when 
    //running on localhost.  A SameSite=Strict cookie may also fail on
    //localhost.  Going with tried and true cookies for now.
    mgrs.ap = (function () {
        var delim = "..diggerhubauth..";
        var sname = "diggerhubauth";
    return {
        save: function (updauth) {
            if(updauth) {
                authobj = updauth; }
            try {
                jt.cookie(sname, authobj.email + delim + authobj.token,
                          //The cookie is rewritten each login.  Good to
                          //expire if inactive, since security and storage
                          //options continue to evolve.
                          30);
                jt.log("login.mgrs.ap.save success");
            } catch (e) {
                jt.log("login.mgrs.ap.save exception: " + e); } },
        read: function () {
            var ret = null;
            try {
                ret = jt.cookie(sname);  //ret null if not found
                if(ret) {
                    if(ret.indexOf(delim) < 0) {
                        jt.log("login.mgrs.ap.read clearing " + ret + ": " +
                               delim + " delimiter not found.");
                        mgrs.ap.clear();
                        ret = null; }
                    else {
                        ret = ret.split(delim);
                        ret[0] = ret[0].replace("%40", "@");
                        if(!jt.isProbablyEmail(ret[0]) || ret[1].length < 20) {
                            jt.log("login.mgrs.ap.read clearing bad values: " +
                                   ret[0] + ", " + ret[1]);
                            mgrs.ap.clear();
                            ret = null; }
                        else {
                            jt.log("login.mgrs.ap.read success");
                            ret = {authname:ret[0], authtoken:ret[1]}; } } }
            } catch (e) {
                jt.log("login.mgrs.ap.read exception: " + e);
                ret = null;
            }
            return ret; },
        clear: function () {
            try {
                jt.cookie(sname, "", -1);
            } catch (e) {
                jt.log("login.mgrs.ap.clear exception: " + e); } },
        signInUsingCookie: function (contf, errf) {
            var ret = mgrs.ap.read();
            if(!ret) {
                return errf(403, "Cookie read failed"); }
            const ps = {an:ret.authname, at:ret.authtoken};
            jt.call("POST", app.util.dr("/api/acctok"), jt.objdata(ps),
                    contf, errf); }
    };  //end mgrs.ap returned functions
    }());


    //The hub account manager handles account actions from the hub page.
    mgrs.hua = (function () {
        const haid = "hubaccountcontentdiv";
        const psicbfs = [];
        function removeAuthParamsFromURL () {
            const parts = {url:window.location.href};
            parts.hashidx = parts.url.indexOf("#");
            if(parts.hashidx >=0) {
                parts.anchor = parts.url.slice(parts.hashidx);
                parts.url = parts.url.slice(0, parts.hashidx); }
            parts.qidx = parts.url.indexOf("?");
            if(parts.qidx >= 0) {
                parts.url = parts.url.slice(0, parts.qidx); }
            window.history.replaceState({}, document.title,
                                        parts.url + (parts.anchor || "")); }
        function initialSignIn (contf, errf) {
            var auth = null;
            if(app.startParams.an && app.startParams.at) {
                auth = {an:app.startParams.an, at:app.startParams.at};
                removeAuthParamsFromURL(); }
            else {
                const cookauth = mgrs.ap.read();
                if(cookauth) {
                    auth = {an:cookauth.authname, at:cookauth.authtoken}; } }
            if(auth) {
                jt.log("login.hua.initialSignIn have auth.an/at");
                jt.call("POST", app.util.dr("/api/acctok"), jt.objdata(auth),
                        contf, errf); }
            else {
                errf(403, "No authentication parameters given"); } }
        function checkIfSignedIn () {
            initialSignIn(
                function (accntok) {
                    jt.log("login.hua.checkIfSignedIn have accntok");
                    app.top.dispatch("hcu", "deserializeAccount", accntok[0]);
                    app.top.dispatch("aaa", "setCurrentAccount",
                                     accntok[0], accntok[1]);
                    authobj = app.top.dispatch("aaa", "getAccount");
                    mgrs.ap.save();
                    mgrs.hua.callPostSignInCBFs();
                    if(app.startParams.anchor === "resetpassword") {
                        const accdiv = jt.byId("hubaccountcontentdiv");
                        if(accdiv) {
                            accdiv.scrollIntoView(); }
                        app.top.dispatch("afg", "accountFanGroup",
                                         "personal", 1); }  //change password
                    else {
                        app.top.dispatch("afg", "accountFanGroup",
                                         "groups", 2); } },  //messages
                function (code, errtxt) {  //not signed in
                    jt.log("login.hua.checkIfSignedIn " + code + ": " + errtxt);
                    app.top.dispatch("afg", "accountFanGroup");
                    if(jt.byId("newacctb")) { //switch to sign in form to start
                        app.top.dispatch("afg", "accountFanGroup",
                                         "offline", 1); } }); }
    return {
        signOut: function () {
            authobj = null;
            mgrs.ap.clear();
            setTimeout(function () {
                app.top.dispatch("afg", "accountFanGroup", "offline", 1); },
                       400); },
        registerPostSignInCBF: function (cbf) {
            psicbfs.push(cbf); },
        callPostSignInCBFs: function () {
            psicbfs.forEach(function (cbf) { cbf(); }); },
        initDisplay: function (dispdiv) {
            dispdiv = dispdiv || haid;
            if(!jt.byId(dispdiv)) {  //no account access on home page. Just
                return; }            //get the app. Listener pages separate.
            app.top.dispatch("aaa", "initialize");
            app.top.dispatch("afg", "runOutsideApp", dispdiv);
            app.pdat.addApresDataNotificationTask("hubCheckIfSignedIn",
                                                  checkIfSignedIn); }
    };  //end mgrs.hua returned functions
    }());



    //The hub account display manager handles account access outside of the
    //app and outside of the main hub page.  Essentially an independent
    //account management interface page.
    mgrs.had = (function () {
    return {
        display: function () {
            window.history.replaceState({}, document.title, "/account");
            jt.out("logodiv", "");  //clear overlay
            jt.out("outercontentdiv", jt.tac2html(
                ["div", {id:"hubactionpagediv"},
                 [["div", {id:"hubactionheaderdiv"},
                   [["div", {id:"homelinkdiv"},
                     ["a", {href:"/", title:"DiggerHub Home Page"},
                      ["img", {src:"/img/appicon.png", cla:"hubacttitleimg"}]]],
                    ["div", {id:"hubactiontitlediv"},
                     "DiggerHub Account"]]],
                  ["div", {id:"contentdiv"},  //as used in digger app
                   ["div", {id:"haddiv"}, "Starting..."]]]]));
            mgrs.hua.initDisplay("haddiv"); }
    };  //end mgrs.had returned functions
    }());


    //The hub sign in manager handles account sign in or join.  Takes a div
    //id for form display and calls back with the account.
    mgrs.hsi = (function () {
        var context = null;
        function getAccount (ao, errf) {
            jt.call("POST", app.util.dr("/api/acctok"), jt.objdata(ao),
                function (accntok) {
                    app.top.dispatch("hcu", "deserializeAccount", accntok[0]);
                    app.top.dispatch("aaa", "setCurrentAccount",
                                     accntok[0], accntok[1]);
                    authobj = app.top.dispatch("aaa", "getAccount");
                    mgrs.ap.save();
                    context.cbf(authobj); },
                errf); }
        function acctFromForm () {
            app.top.dispatch("afg", "runOutsideApp", context.divid,
                             context.cbf);
            app.top.dispatch("afg", "accountFanGroup", "offline", 1); }
        function acctFromCookie () {
            const cookauth = mgrs.ap.read();
            if(cookauth) {
                getAccount({an:cookauth.authname, at:cookauth.authtoken},
                           acctFromForm); }
            else {
                acctFromForm(); } }
        function acctFromParameters() {
            if(app.startParams.an && app.startParams.at) {
                getAccount({an:app.startParams.an, at:app.startParams.at},
                           acctFromCookie); }
            else {
                acctFromCookie(); } }
    return {
        noteUpdatedAccount: function (ua, utok) {
            app.top.dispatch("hcu", "deserializeAccount", ua);
            app.top.dispatch("aaa", "setCurrentAccount", ua, utok);
            authobj = app.top.dispatch("aaa", "getAccount");
            mgrs.ap.save(); },
        signIn: function (formDispId, callbackfunc) {
            var acct = app.top.dispatch("aaa", "getAccount");
            if(acct && acct.dsId !== "101") {
                return callbackfunc(acct); }
            context = {divid:formDispId, cbf:callbackfunc};
            acctFromParameters(); }
    };  //end mgrs.hsi returned functions
    }());


    //The announcement manager handles homepage dynamic announcements.
    mgrs.annc = (function () {
    return {
        display: function () {
            jt.out("announcediv", ""); }
            // const betaurl = "/beta";
            // jt.out("announcediv", jt.tac2html(
            //     ["div", {id:"anncbetadiv"},
            //      ["a", {href:betaurl}, "Beta test Digger"]])); }
    };  //end mgrs.annc returned functions
    }());


    //The beta test questions manager handles defined survey questions.
    mgrs.btq = (function () {
        const nevudef = ["Never", "Unlikely", "Unsure",
                         "Probably", "Definitely"];
        const sdefs = {
            pretest:[
                {q:"How many albums do you own?",
                 id:"ttlab", qtype:"radio",
                 sel:["Only a few", "Several", "Hundreds"]},
                {q:"How would you describe the music you have?",
                 id:"varmus", qtype:"radio",
                 sel:["Varied", "Mostly similar genre"]},
                {q:"How many albums have you purchased in the past year?",
                 id:"ablastyr", qtype:"range",
                 sel:["0", "1", "2-5", "6-9", "10+"]},
                {q:"How many times have you seen live music in the past year?",
                 id:"livelastyr", qtype:"range",
                 sel:["0", "1", "2-5", "6-9", "10+"]},
                {q:"Which platform will you be testing with?",
                 id:"whichplat", qtype:"radio", sel:["iOS", "Android"]}],
            aftertest:[
                {q:"What effect did rating a song have on your listening?",
                 id:"rateff", qtype:"radio",
                 sel:["Detracted", "Neutral", "Enhanced"]},
                {q:"What was the first listening situation you filtered for?",
                 id:"firstlisten", qtype:"text"},
                {q:"What was the second listening situation you tried?",
                 id:"secondlisten", qtype:"text"},
                {q:"Was anything bad about your Digger experience?",
                 id:"badstuff", qtype:"longtext"},
                {q:"What was good about your Digger experience?",
                 id:"goodstuff", qtype:"longtext"},
                {q:"How likely are you to use Digger in the future?",
                 id:"usefut", qtype:"range", sel:nevudef},
                {q:"Would you recommend Digger to others?",
                 id:"recommend", qtype:"range", sel:nevudef},
                {q:"Which gift card would you prefer?",
                 id:"giftcard", qtype:"radio", sel:["Bandcamp", "Amazon"]},
                {q:"Can the Digger project contact you in the future?",
                 id:"contact", qtype:"radio", sel:["No", "Yes"]}]};
        const rend = {
            radio:function (qas, qid, sel) {
                return jt.tac2html(
                    ["div", {cla:"btqradiocontdiv"},
                     sel.map((v) =>
                         ["div", {cla:"radiobdiv"},
                          [["input", {type:"radio", id:qid + v + "RadioButton",
                                      name:qid + "Radios", value:v,
                                      checked:jt.toru(qas[qid] === v),
                                      onclick:mdfs("btq.setAnswer", "event",
                                                   "radio", qid, v)}],
                           ["label", {fo:qid + v + "RadioButton",
                                      cla:"btqradlab"}, v]]])]); },
            range:function (qas, qid, sel) {
                return jt.tac2html(
                    ["div", {cla:"btqrangecontdiv"},
                     sel.map((v, idx) =>
                         ["div", {cla:"btqrangecelldiv"},
                          [["div", {cla:"btqrangelabeldiv"},
                            ["label", {fo:qid + v + "RadioButton"},v]],
                           ["input", {type:"radio", id:qid + v + "RadioButton",
                                      name:qid + "Radios", value:idx,
                                      checked:jt.toru(qas[qid] === idx),
                                      onclick:mdfs("btq.setAnswer", "event",
                                                   "range", qid, idx)}]]])]); },
            text:function (qas, qid) {
                return jt.tac2html(
                    ["input", {type:"text", value:qas[qid] || "", size:28,
                               id:qid + "txtin",
                               oninput:mdfs("btq.setAnswer", "event",
                                            "text", qid)}]); },
            longtext:function (qas, qid) {
                return jt.tac2html(
                    ["textarea", {id:qid + "txtin", rows:5, cols:40,
                                  oninput:mdfs("btq.setAnswer", "event",
                                               "longtext", qid)},
                     qas[qid] || ""]); } };
        const qtexttypes = ["text", "longtext"];
        var ctx = null;
        function findUnanswered (tdef, stint) {
            const qas = stint.stdat[tdef] || {};
            const noval = sdefs[tdef].find((q) =>
                ((qtexttypes.includes(q.qtype) && !qas[q.id]) ||
                 (qas[q.id] === undefined)));
            return noval; }
    return {
        setAnswer: function (ignore /*event*/, qtype, qid, val) {
            if(qtexttypes.includes(qtype)) {
                val = jt.byId(qid + "txtin").value; }
            jt.out(qid + "qerrdiv", "");
            ctx.stint.stdat[ctx.tdef][qid] = val; },
        checkAnswers: function () {
            app.prof.dispatch("util", "deactivateButton", "btqcontb");
            sdefs[ctx.tdef].forEach(function (q) {  //clear any prev errmsgs
                jt.out(q.id + "qerrdiv", ""); });
            const noval = findUnanswered(ctx.tdef, ctx.stint);
            if(noval) {
                jt.out(noval.id + "qerrdiv", "Please answer this question");
                app.prof.dispatch("util", "activateButton", "btqcontb");
                return; }
            ctx.cbf(); },
        completed: function (tdef, stint) {
            return !findUnanswered(tdef, stint); },
        survey: function (testdef, divid, respstint, donefunc) {
            ctx = {tdef:testdef, tdiv:divid, stint:respstint, cbf:donefunc};
            if(mgrs.btq.completed(ctx.tdef, ctx.stint)) {
                return ctx.cbf(); }
            ctx.stint.stdat[ctx.tdef] = ctx.stint.stdat[ctx.tdef] || {};
            const qas = ctx.stint.stdat[ctx.tdef];
            jt.out(ctx.tdiv, jt.tac2html(
                [sdefs[ctx.tdef].map((q) =>
                    ["div", {id:q.id + "contdiv", cla:"btqcontdiv"},
                     [["div", {id:q.id + "qtdiv", cla:"btqtdiv"}, q.q],
                      ["div", {id:q.id + "qerrdiv", cla:"btqerrdiv"}],
                      ["div", {id:q.id + "qadiv", cla:"btqadiv"},
                       rend[q.qtype](qas, q.id, q.sel)]]]),
                 ["div", {cla:"dlgbuttonsdiv"},
                  ["button", {type:"button", id:"btqcontb",
                              onclick:mdfs("btq.checkAnswers")},
                    "Continue"]]])); }
    };  //end mgrs.btq returned functions
    }());


    //The beta test program display manager handles a beta testing process
    mgrs.btp = (function () {
        const supplink = jt.tac2html(
            ["a", {href:"mailto:" + app.supnm + "@" + app.domain}, "support"]);
        const hublink = jt.tac2html(
            ["a", {href:"https://diggerhub.com"}, "DiggerHub"]);
        const bprgnm = "beta1";
        const progmax = 0;  //Clear all Active StInt before changing.
        const btpdivs = ["btphellodiv", "btpnavdiv", "btpdetdiv", "btpcpdiv"];
        var btst = null;   //beta test program general status
        var acct = null;   //tester DigAcc
        var stint = null;  //step interaction info for tester
        var cnts = null;  //song rating info
        function isopen () {
            //the penultimate tester does not see a "testing closed" notice
            return (!btst || (btst.active + btst.complete <= progmax)); }
        function callstat (txt) {
            if(txt) {  //new message, not clearing the display
                jt.log("btp.callstat " + txt); }
            jt.out("btpcpdiv", txt); }
        function errf (code, errtxt) { jt.out("btpcpdiv", "Call failed code " +
                                              code + ": " + errtxt); }
        function over50 (cnt) {
            if(cnt > 50) { return "over 50"; }
            return String(cnt); }
        const steps = {
            intro:{  //verify account, stint, btst
                cmp:function () {
                    return (btst && acct && stint); },
                display:function () {
                    jt.out("btpnavdiv", "To participate, you must have at least 50 songs on your Android or iOS device you will listen to with Digger.  You'll record your impressions as you listen, then try continuous selection in two of your most common listening situations.  What you tell us about your experience will be vital to the Digger project.");
                    jt.out("btpdetdiv", jt.tac2html(
                        [["p", {id:"btpirwrdp"}, "As a small gesture of appreciation for your testing, you will be sent a $50 Bandcamp or Amazon gift card, whichever you prefer.  You'll also have the opportunity to be directly involved in new feature development if you like."],
                         ["div", {id:"btpixdiv"}]]));
                    if(!btst) {  //verify beta test still active first
                        callstat("Checking beta test program status...");
                        const url = app.util.cb("api/betastat",
                                                {sitype:bprgnm});
                        return jt.call("GET", url, null,
                            function (statrets) {
                                callstat("");
                                btst = statrets[0];
                                mgrs.btp.dispCurrStep(); },
                            errf); }
                    if(!isopen()) {
                        jt.out("btpirwrdp", "This round of beta testing is now closed and all gift cards have been reserved.  You are welcome to sign up for priority consideration in any future testing."); }
                    if(!acct || acct.dsId === "101") {  //sign in first
                        const siid = "hubaccountcontentdiv";  //like main page
                        jt.out("btpixdiv", "To continue, join or sign in.");
                        jt.byId("hubaccountcontentdiv").style.display = "block";
                        return mgrs.hsi.signIn(siid, function (siacc) {
                            acct = siacc;
                            mgrs.btp.dispCurrStep(); }); }
                    jt.byId("hubaccountcontentdiv").style.display = "none";
                    if(!stint) {  //init stint to register interest
                        jt.out("btpixdiv", "");
                        callstat("Fetching your testing info...");
                        const data = jt.objdata(
                            {an:acct.email, at:acct.token, sitype:bprgnm,
                             confcode:app.startParams.confcode});
                        return jt.call("POST", app.util.dr("/api/betastat"),
                            data,
                            function (stints) {
                                callstat("");
                                stint = stints[0];
                                stint.stdat = stint.stdat || "{}";
                                stint.stdat = JSON.parse(stint.stdat);
                                mgrs.btp.dispCurrStep(); },
                            errf); } } },
            emconf:{  //confirm email communication
                cmp:function () {
                    return (stint.status !== "Pending"); },  //Active|Complete
                display:function () {
                    jt.out("btpnavdiv", "Beta testing normally takes a couple of days.  After you start, your beta testing position is guaranteed, and you can complete your testing whenever you feel like listening to music over the next 3 weeks.  To confirm your email and start your beta test, request your testing invite:");
                    if(!isopen()) {
                        jt.out("btpnavdiv", "This round of beta testing is currently closed and all gift cards are spoken for.  If you would like priority consideration for a future testing round, or an extension of this round, request a testing invite to reserve your spot:"); }
                    jt.out("btpdetdiv", jt.tac2html(
                        ["a", {href:"#sendInvite",
                               onclick:mdfs("btp.sendInvite")},
                         "Send Invitation"])); } },
            survey:{
                cmp:function () {
                    return (((stint.status === "Active") ||
                             (stint.status === "Complete")) &&
                            mgrs.btq.completed("pretest", stint)); },
                display:function () {
                    if((stint.status === "Active") &&
                       (isopen() || stint.stdat.admincleared)) {
                        jt.out("btpnavdiv", jt.tac2html(
                            ["div", {id:"btqsurveytitlediv"},
                             "Beta Test Setup Questions:"]));
                        mgrs.btq.survey("pretest", "btpdetdiv", stint,
                                        mgrs.btp.saveStep); }
                    else if(stint.status === "Abandoned") {
                        jt.out("btpnavdiv", "Your beta testing was incomplete. After 3 weeks it was marked as abandoned to make room for another tester to go ahead.  If you would like to inquire whether it might be possible to re-activate your beta test, contact " + supplink + ". Your DiggerHub account is still active, your song impressions continue to be saved, and hopefully Digger will continue to be a valuable music listening tool for you."); }
                    else {  //!isopen() or status "Queued" or whatever
                        jt.out("btpnavdiv", "Thanks for your interest in beta testing Digger! This beta testing round is now closed, but your place in line has been noted and we'll be in touch if there's any more budget for gift cards. Meanwhile if you want to record your music impressions while listening and enjoy filtered continuous selection, you can download Digger at no cost from " + hublink + "."); } } },
            rating:{  //use digger, monitor progress
                cmp:function () {
                    return (stint.status === "Complete" || 
                            (cnts && cnts.ttl >= 50 && cnts.mto >= 6)); },
                display:function () {
                    jt.out("btpnavdiv", "Your beta test has started! If you have not already installed Digger for " + stint.stdat.pretest.whichplat + ", click the download link on " + hublink + ", then sign in with the app and start listening.  Return to this page to see your progress.  If you have any questions email " + supplink + ". Thanks for testing!");
                    if(cnts && cnts.ttl > 0) {
                        jt.out("btpnavdiv", "So far you've described <b>" + over50(cnts.ttl) + "</b> songs from your collection and listened to <b>" + over50(cnts.mto) + "</b> songs more than once.  After listening to 50+ songs, use the filter toggles and range selectors to try filtered continuous selection in at least two different listening situations.  If you have any questions, concerns, comments or anything else email " + supplink + ". Thanks for testing!"); }
                    jt.out("btpdetdiv", jt.tac2html(
                        ["a", {href:"#refreshCounts",
                               onclick:mdfs("btp.refreshSongCounts")},
                         "Refresh Song counts"]));
                    if(!cnts) {
                        mgrs.btp.refreshSongCounts(); } } },
            response:{  //minimum digger usage reqs met, get reactions
                cmp:function () {
                    return mgrs.btq.completed("aftertest", stint); },
                display:function () {
                    jt.out("btpnavdiv", jt.tac2html(
                        ["div", {id:"btqsurveytitlediv"},
                         "Beta Test Finishing Questions:"]));
                    mgrs.btq.survey("aftertest", "btpdetdiv", stint,
                                    mgrs.btp.saveStep); }},
            thanks:{  //responses being reviewed, gift card conf email after
                cmp:function () {
                    return (stint.status === "Complete"); },
                display:function () {
                    jt.out("btpnavdiv", "Thanks for beta testing! Your responses have all been recorded and support will mark your testing complete when they send out your gift card.  If you have any questions or anything else occurs to you email " + supplink + ".  Your effort and insights are very much appreciated."); } },
            done:{  //gift card sent, thanks again
                cmp:function () { return false; },
                display:function () {
                    jt.out("btpnavdiv", "Thanks again for testing. Your gift card has been sent.  If you think of anything else, email " + supplink +", the Digger project appreciates your help!"); } } };
        function updateCountsFromSongs (fetchedSongs) {
            const now = new Date().toISOString();
            cnts = {ttl:0, mto:0, calcts:now, oldest:now, newest:""};
            fetchedSongs.forEach(function (s) {
                if(s.created < cnts.oldest) {
                    cnts.oldest = s.created; }
                if(s.modified > cnts.newest) {
                    cnts.newest = s.modified; }
                cnts.ttl += 1;
                if(s.pc > 1) {
                    cnts.mto += 1; } });
            stint.stdat.cnts = cnts;
            mgrs.btp.saveStep(); }
        function helloLineHTML () {
            const gw = "Thanks for your interest in the Digger Beta Testing Program!";
            const sw = "Welcome back $DIGNAME!";
            if(acct && acct.dsId !== "101") {
                return sw.replace(/\$DIGNAME/g, acct.firstname); }
            return gw; }
    return {
        refreshSongCounts: function () {
            jt.out("btpdetdiv", "");
            callstat("Refreshing song counts...");
            const data = jt.objdata(
                {an:acct.email, at:acct.token, sitype:bprgnm,
                 action:"songCounts", platform:stint.stdat.pretest.whichplat});
            jt.call("POST", app.util.dr("/api/betastat"), data,
                function (songs) {
                    callstat("");
                    updateCountsFromSongs(songs);
                    mgrs.btp.dispCurrStep(); },
                errf); },
        sendInvite: function () {
            jt.out("btpdetdiv", "Sending...");
            const data = jt.objdata(
                {an:acct.email, at:acct.token, sitype:bprgnm,
                 action:"sendInvite"});  //text and auth server side
            jt.call("POST", app.util.dr("/api/betastat"), data,
                function () {
                    jt.out("btpdetdiv",
                           "Invitation sent, check your email."); },
                errf); },
        saveStep: function () {  //stint already updated by caller
            callstat("Saving beta test progress...");
            const data = jt.objdata(
                {an:acct.email, at:acct.token, sitype:bprgnm,
                 action:"save", stdat:JSON.stringify(stint.stdat)});
            jt.call("POST", app.util.dr("/api/betastat"), data,
                function (stints) {
                    stint = stints[0];
                    stint.stdat = JSON.parse(stint.stdat);
                    callstat("");
                    mgrs.btp.dispCurrStep(); },
                errf); },
        dispCurrStep: function () {
            var step = Object.keys(steps).find((st) => !steps[st].cmp());
            btpdivs.forEach(function (id) { jt.out(id, ""); });
            jt.out("btphellodiv", helloLineHTML());
            steps[step].display(); },
        display: function () {
            window.history.replaceState({}, document.title, "/beta");
            jt.out("sitecontentdiv", jt.tac2html(
                ["div", {id:"btpcontentcontainerdiv"},
                 [["div", {id:"btptitlediv"},
                   [["a", {href:"/"}, 
                     ["img", {src:"img/appicon.png", style:"max-height:64px"}]],
                    "Digger Beta Test"]],
                  ["div", {id:"btpcontentdiv"},
                   btpdivs.map((d) => ["div", {id:d}])],
                  ["div", {id:"btpacctformdiv"},
                   ["div", {id:"hubaccountcontentdiv", cla:"boxedcontentdiv",
                            style:"display:none"}]]]]));
            app.top.dispatch("aaa", "initialize");
            app.top.dispatch("afg", "runOutsideApp", "hubaccountcontentdiv");
            app.pdat.addApresDataNotificationTask("betaDisplay", function () {
                mgrs.btp.dispCurrStep(); }); }
    };  //end mgrs.btp returned function
    }());


    //The marketing message display manager handles special case displays
    //like promo code redemption.
    mgrs.mmd = (function () {
        function displayContent (html) {
            const contactdiv = jt.byId("contactdiv");
            if(contactdiv) {
                contactdiv.style.display = "none"; }
            jt.out("sitecontentdiv", jt.tac2html(
                [["div", {id:"logodiv"},
                  ["a", {href:"/"},
                   ["img", {src:"img/appicon.png"}]]],
                 ["div", {id:"mmdcontentdiv"},
                  html]])); }
    return {
        iosappstore: function () {
            window.history.replaceState({}, document.title, "/iosappstore");
            if(!app.startParams.code) {
                return displayContent("No App Store code given. Check the link from the email you received."); }
            displayContent(jt.tac2html(
                ["div", {id:"iosappstorediv"},
                 ["To redeem your App Store code for Digger:",
                  ["ol", {cla:"mktmsglist"},
                   [["li", "Open your profile in the App Store"],
                    ["li", "Select \"Redeem Gift Card or Code\""],
                    ["li", "Use your camera to read the boxed code below:"]]],
                  ["div", {cla:"appstorecodebox"},
                   app.startParams.code]]])); }
    };  //end mgrs.mmd returned functions
    }());


    //The download manager handles any extra steps related to downloading
    //the app.
    mgrs.dld = (function () {
        const posdiv = "downloadsdiv";
        const dispdiv = "dloverlaydiv";
        const templates = {
            you: "Your music collection is missing you.  Literally.  Without knowing what you think and feel, your library can't help find what you want to hear next.<p>Adjust the song rating controls to match how you feel about what you are hearing. Comment and share if you are inspired. Filter what you want and let Digger fetch and play.</p>infolinkbuttons",
            iosp: "ipem(Request a promotional code) to evaluate Digger at no cost, or help support ongoing development and link(buy Digger for iOS).",
            droidp: "Request a dpem(promotional link) to evaluate Digger at no cost, or help support ongoing development and link(buy Digger for Android).",
            webapp: "Digger is a microserver you access using a web browser.  If you have a relatively recent computer, link(Download Digger) as a prebuilt package.  If you have an older computer, or if you already have node.js installed, follow the $gitinstall instructions.  For setup details, see the $webappdoc description page." };
        function iosPromoEmailLink () {
            const emaddr = app.docs.subPlaceholders(null, null, "SUPPEMAIL");
            const subj = "Digger for iOS promo code";
            const body = "Hi,\n\nI'd like to help evaluate Digger for iOS. Please send me a promotional code to get Digger at no cost from the App Store.\n\nThanks,\n";
            const link = "mailto:" + emaddr + "?subject=" + jt.dquotenc(subj) +
                  "&body=" + jt.dquotenc(body);
            return link; }
        function droidPromoEmailLink () {
            const emaddr = app.docs.subPlaceholders(null, null, "SUPPEMAIL");
            const subj = "Digger for Android promo code";
            const body = "Hi,\n\nPI'd like to help evaluate Digger for Android. Please send me a promotional link to get Digger at no cost from Google Play.\n\nThanks,\n";
            const link = "mailto:" + emaddr + "?subject=" + jt.dquotenc(subj) +
                  "&body=" + jt.dquotenc(body);
            return link; }
        function infoLinkButtonsHTML () {
            return jt.tac2html(
                ["div", {cla:"dlgbuttonsdiv"},
                 [["button", {type:"button",
                              onclick:jt.fs("app.login.closeDLOver()")},
                   "Get Digger"],
                  ["button", {type:"button",
                              onclick:mdfs("dld.openManual")},
                   "More Info"]]]); }
        function displayOverlay (tid, targ) {
            var txt = templates[tid];
            txt = txt.replace(/link\(([^)]*)\)/, function (ignore, linkt) {
                return jt.tac2html(
                    ["a", {href:targ,
                           onclick:"window.open('" + targ + "');return false"},
                     ["span", {cla:"downloadlinkspan"}, linkt]]); });
            txt = txt.replace(/dpem\(([^)]*)\)/, function (ignore, linkt) {
                return jt.tac2html(
                    ["a", {href:droidPromoEmailLink()}, linkt]); });
            txt = txt.replace(/ipem\(([^)]*)\)/, function (ignore, linkt) {
                return jt.tac2html(
                    ["a", {href:iosPromoEmailLink()}, linkt]); });
            txt = txt.replace("infolinkbuttons", infoLinkButtonsHTML());
            const repls = [
                {u:"docs/websrvapp.html",
                 m:"$webappdoc",
                 t:"Webserver App"},
                {u:"https://github.com/theriex/digger#user-content-install",
                 m:"$gitinstall",
                 t:"source install", s:"downloadlinkspan"}];
            repls.forEach(function (r) {
                txt = txt.replace(r.m, jt.tac2html(
                    ["a", {href:r.u,
                           onclick:"window.open('" + r.u + "');return false"},
                     ["span", {cla:r.s || ""}, r.t]])); });
            txt = jt.tac2html(
                ["div", {id:"dlovrcontdiv"},
                 [["div", {id:"dloverxdiv"},
                   ["a", {href:"#close",
                          onclick:jt.fs("app.login.closeDLOver()")}, "X"]],
                  ["div", {id:"dlovertxtdiv"}, txt]]]);
            const pos = jt.geoPos(jt.byId(posdiv));
            const dd = jt.byId(dispdiv);
            dd.style.display = "block";
            dd.style.left = pos.x + "px";
            dd.style.top = pos.y + "px";
            dd.style.height = pos.h + "px";
            dd.style.width = pos.w + "px";
            jt.out(dispdiv, txt); }
    return {
        displayInterstitial: function () {
            displayOverlay("you"); },
        openManual: function () {
            mgrs.dld.closeOverlay();
            app.docs.displayDoc("hpgoverlaydiv", "manual.html"); },
        closeOverlay: function () {
            jt.out(dispdiv, "");
            jt.byId(dispdiv).style.display = "none"; },
        detail: function (event) {
            if(event && event.target && event.target.href) {
                const nopop = ["you", "apple", "play.google"];
                if(nopop.every((np) => !event.target.href.includes(np))) {
                    displayOverlay("webapp", event.target); }
                else {
                    window.open(event.target.href); } }
            return false; }
    };  //end mgrs.dld returned functions
    }());


    //The marquee manager handles headline text in the default display
    mgrs.mrq = (function () {
        const mst = {  //marguee settings
            fis:0.3,   //fade-in seconds
            fos:1.2,   //fade-out seconds
            dts:8};    //text display time seconds
        const mhds = [
            "Filter what you want to hear",
            "Buy an album this week",
            "Record your impressions",
            "Connect to DiggerHub with the app"];
        var idx = 0;
    return {
        nextStatement: function () {
            const md = jt.byId("marqueediv");
            if(!md) { return; }
            md.style.transition = "opacity " + mst.fos + "s";
            md.style.opacity = 0.0;
            setTimeout(function () {
                md.innerHTML = mhds[idx] + ".";
                idx = (idx + 1) % mhds.length;
                md.style.transition = "opacity " + mst.fis + "s";
                md.style.opacity = 1.0; }, mst.fos * 1000);
            setTimeout(mgrs.mrq.nextStatement, (mst.fis + mst.dts) * 1000); },
        runMarquee: function () {
            if(jt.byId("marqueediv")) { return; }  //already set up and running
            if(!jt.byId("headertextdiv")) { return; }  //no space to run in
            jt.out("headertextdiv", jt.tac2html(
                ["div", {id:"marqueediv"}, "&nbsp;"]));
            mgrs.mrq.nextStatement(); }
    };  //end mgrs.mrq returned functions
    }());


    //The slides manager handles displaying how the app works
    mgrs.sld = (function () {
        const slides = [8000, 5200, 2200, 4800, 2800];
        const srcp = "docs/slideshow/slide$I.png";
        var idx = 0;
        var tmo = null;
    return {
        nextSlide: function (slideindex) {
            var waitdur = 8000;
            clearTimeout(tmo);
            const previdx = idx;
            if(slideindex >= 0) {
                idx = slideindex; }
            else {
                idx = (idx + 1) % slides.length;
                waitdur = slides[idx]; }
            jt.out("slidepgindspan", jt.tac2html(
                slides.map((ignore /*millis*/, i) =>
                    ["a", {href:"#slide" + i, onclick:mdfs("sld.nextSlide", i)},
                     ["img", {cla:((i === idx)? "sldselimg" : "sldimg"),
                              src:srcp.replace(/\$I/g, i)}]])));
            jt.byId("prevslide").src = srcp.replace(/\$I/g, previdx);
            const currslide = jt.byId("currslide");
            currslide.style.opacity = 0.0;
            setTimeout(function () {
                currslide.src = srcp.replace(/\$I/g, idx);
                currslide.style.opacity = 1.0; }, 500);  //match css transition
            if(slideindex >= 0 && tmo) { //pause on specific slide
                clearTimeout(tmo);
                tmo = null; }
            tmo = setTimeout(mgrs.sld.nextSlide, waitdur); },
        runSlideshow: function () {
            if(!jt.byId("slidesdiv")) { return; }
            jt.out("slidesdiv", jt.tac2html(
                [["div", {id:"slidepgdiv"},
                  ["span", {id:"slidepgindspan"}]],
                 ["div", {id:"slidedispdiv"},
                  [["img", {src:srcp.replace(/\$I/g, 0)}],  //use space
                   ["img", {id:"prevslide", src:srcp.replace(/\$I/g, 0)}],
                   ["img", {id:"currslide", src:srcp.replace(/\$I/g, 0)}]]]]));
            mgrs.sld.nextSlide(0); }
    };  //end mgrs.sld returned functions
    }());


    //The songfinder manager handles the song connect process
    mgrs.sgf = (function () {
    return {
        spotifyAvailability: function (song) {
            const ret = {svc:"Spotify", av:"no", links:[]};
            if(song.spid && song.spid.startsWith("z:")) {
                const du = "https://diggerhub.com/digger?songid=" + song.dsId;
                const su = "https://open.spotify.com/track/" +
                      song.spid.slice(2);
                ret.links = [{txt:"Digger", url:du}, {txt:"Track", url:su}];
                ret.av = "yes"; }
            return ret; },
        amazonAvailability: function (song) {
            const st = jt.enc(song.ti + " " + song.ar).replace(/%20/g, "+");
            const su = "https://www.amazon.com/s?k=" + st;
            return {svc:"Amazon", av:"maybe",
                    links:[{txt:"Search", url:su}]}; },
        youtubeAvailability: function (song) {
            const st = jt.enc(song.ti + " " + song.ar).replace(/%20/g, "+");
            const su = "https://music.youtube.com/search?q=" + st;
            return {
                svc:"YouTube", av:"maybe",
                links:[{txt:"Search", url:su}]}; },
        bandcampAvailability: function (song) {
            const st = jt.enc(song.ti + " " + song.ar).replace(/%20/g, "%2B");
            const su = "https://bandcamp.com/search?item_type&q=" + st;
            return {svc:"Bandcamp", av:"maybe",
                    links:[{txt:"Search", url:su}]}; },
        availabilityGlyph: function (av) {
            switch(av) {
            case "yes": return "&check;";
            case "no": return "x";
            default: return "?"; } },
        makeFindDisplay: function (song) {
            const savs = [{a:"Title", v:song.ti, s:"font-weight:bold;"},
                          {a:"Artist", v:song.ar, s:""},
                          {a:"Album", v:song.ab, s:"opacity:0.7;"}];
            const svcs = [mgrs.sgf.spotifyAvailability(song),
                          //tidal (no web player - no free access link)
                          //audible (owned by amazon, using amazon access)
                          //apple (music.apple.com - no free access link)
                          mgrs.sgf.youtubeAvailability(song),
                          mgrs.sgf.bandcampAvailability(song),
                          mgrs.sgf.amazonAvailability(song)];
            jt.out("sgfdiv", jt.tac2html(
                [["div", {id:"songfindertitlediv"}, "Song Finder"],
                 ["div", {id:"sgfsongiddiv"},
                  ["table", {id:"songavtable"},
                   savs.map((sav) =>
                       ["tr",
                        [["td", {cla:"sgfattr"}, sav.a],
                         ["td", {cla:"sgfval", style:sav.s}, sav.v]]])]],
                 ["div", {id:"sgfsvcsdiv"},
                  ["table", {id:"availtable"},
                   svcs.map((svc) =>
                       ["tr", {cla:"sgfsvcline"},
                        [["td", mgrs.sgf.availabilityGlyph(svc.av)],
                         ["td", ["div", {cla:"sgfsvcname"}, svc.svc]],
                         ["td", svc.links.map((link, i) =>
                             [(i? "&nbsp;&nbsp;&nbsp;" : ""),
                              ["a", {href:link.url,
                                     onclick:"window.open('" + link.url +
                                             "');return false"},
                               link.txt]])]]])]]])); },
        displayContent: function () {
            if(!authobj) {
                jt.out("sgfdiv", "Login required to use the song finder."); }
            else if(!app.startParams.songid) {
                jt.out("sgfdiv", "No songid specified"); }
            else {
                jt.out("sgfdiv", "Fetching Song " + app.startParams.songid);
                const dat = {an:authobj.email, at:authobj.token,
                             songid:app.startParams.songid};
                jt.call("POST", app.util.dr("/api/songtip"), jt.objdata(dat),
                        function (songs) {
                            mgrs.sgf.makeFindDisplay(songs[0]); },
                        function (code, errtxt) {
                            return jt.out("sgfdiv", "Fetch failed " +
                                          code + ": " + errtxt); },
                        jt.semaphore("sgf.songtip")); } },
        display: function () {
            jt.out("logodiv", "");  //clear overlay
            jt.out("outercontentdiv", jt.tac2html(
                ["div", {id:"sgfdiv"}]));
            mgrs.sgf.displayContent(); }
    };  //end mgrs.sgf returned functions
    }());


    //The response manager handles visitor interactions with a curated wt20.
    mgrs.rsp = (function () {
        const rst = {recs:[], chgs:[], resp:{d:null, tmo:null},
                     songs:{d:null, tmo:null}, bmks:{d:null, tmo:null}};
        function serializeResponse (r) {
            r.acts = r.acts || [];
            r.acts = JSON.stringify(r.acts); }
        function deserializeResponse (r) {
            if(r.acts && typeof r.acts === "string") {
                r.acts = JSON.parse(r.acts); }
            if(!r.acts) { r.acts = []; } }
        function resetRespIfStale () {  //tab has been open a long time..
            const stalems = 4 * 60 * 60 * 1000;
            if(rst.resp && rst.resp.d) {
                const rebchk = jt.isoString2Time(rst.resp.d.rebchk ||
                                                 "1970-01-01T00:00:00Z");
                if(Date.now() - rebchk.getTime() < stalems) {
                    return; }  //not stale
                rst.resp.d.acts = [];  }  //reset response actions
            jt.log("resetRespIfStale resetting rst mapping fields");
            const mfs = ["songs", "bmks"];
            mfs.forEach(function (key) {
                if(rst[key].d || rst[key].tmo) {
                    clearTimeout(rst[key].tmo);
                    rst[key].d = null; } }); }
        function fetchResponse () {
            clearTimeout(rst.resp.tmo);  //reset time if already waiting
            rst.resp.tmo = setTimeout(function () {
                rst.resp.tmo = null;
                const pobj = {aid:authobj.dsId, sasid:rundata.dsId};
                const dat = app.prof.dispatch("util", "authdata", pobj);
                jt.call("POST", app.util.dr("/api/fetchresp"), dat,
                        function (resps) {
                            clearTimeout(rst.resp.tmo);
                            rst.resp.d = resps[0];
                            deserializeResponse(rst.resp.d);
                            rst.resp.d.rebchk = new Date().toISOString();
                            redrawResponseControls(); },
                        function (code, errtxt) {
                            jt.log("fetchResponse failed " + code +
                                   ": " + errtxt); }); }, 100); }
        function noaccResponseAction () {
            return jt.tac2html(
                ["button", {type:"button",
                            onclick:mdfs("rsp.requireAccToRespond")},
                 "Add to Queue"]); }
        function noResponseAction (s) {
            return jt.tac2html(
                ["button", {type:"button", id:"add2qb" + s.dsId,
                            onclick:mdfs("rsp.addToQueue", s.dsId)},
                 "Add to Queue"]); }
        function ravm (a, b, tf) {  //response attribute value match
            tf = tf || "ti";  //bookmark.ab is ti if bmt:Song
            return ((a.smar === b.smar && a.smti === b["sm" + tf]) ||
                    (a.ar === b.ar && a.ti === b[tf])); }
        function addRMCTN (v, rs, cs) {  //add resp map change tracking notice
            const mes = [v, rs.dsId, cs.dsId, rs.smti];
            rst.chgs.push(mes.join(" ")); }
        function verifyResponseRebuildTime (timestamp) {
            const rebchk = rst.resp.d.rebchk;
            if(!rebchk || rebchk < timestamp) {
                rst.resp.d.rebchk = timestamp; } }
        function saveUpdatedResponse () {
            clearTimeout(rst.resp.svto);
            rst.resp.svto = setTimeout(function () {
                rst.resp.svto = null;
                serializeResponse(rst.resp.d);
                const dat = app.prof.dispatch("util", "authdata", rst.resp.d);
                jt.call("POST", app.util.dr("/api/saveresp"), dat,
                        function (resps) {
                            rst.resp.svto = null;
                            rst.resp.d = resps[0];
                            deserializeResponse(rst.resp.d);
                            redrawResponseControls(); },
                        function (code, errtxt) {
                            jt.log("saveResponse failed " + code +
                                   ": " + errtxt); }); }, 1000); }
        function remapSongResponses () {
            rst.chgs = [];
            rst.recs.forEach(function (rs) {  //recommended songs from SASum
                const cs = rst.songs.d.find((cs) => ravm(rs, cs));
                if(cs) {  //have corresponding song in collection
                    const as = rst.resp.d.acts.find((as) =>
                        as.recid === rs.dsId && as.sngid === cs.dsId);
                    if(!as) {  //no existing song response action mapping
                        rst.resp.d.acts.push({recid:rs.dsId, sngid:cs.dsId,
                                              bmkid:"", updts:cs.modified});
                        addRMCTN("Added", rs, cs); }
                    else {  //have existing song mapping
                        if(as.updts < cs.modified) {
                            as.updts = cs.modified;
                            verifyResponseRebuildTime(as.updts);
                            addRMCTN("Updated", rs, cs); } } } });
            if(rst.chgs.length) {
                saveUpdatedResponse(); } }
        function rebuildResponseSongs () {
            clearTimeout(rst.songs.tmo);  //reset time if already scheduled
            rst.songs.tmo = setTimeout(function () {
                const pobj = {artis:JSON.stringify(
                    rst.recs.map((s) => ({ar:s.ar, ti:s.ti})))};
                const dat = app.prof.dispatch("util", "authdata", pobj);
                jt.call("POST", app.util.dr("/api/collmatch"), dat,
                        function (songs) {
                            clearTimeout(rst.songs.tmo);  //don't refetch
                            rst.songs.d = songs;
                            remapSongResponses(); },
                        function (code, errtxt) {
                            jt.log("rebuildResponseSongs collmatch failed " +
                                   code + ": " + errtxt); }); }, 100); }
        function responseSongDisplay (sid) {
            const rsg = (rst.songs.d && rst.songs.d.find &&
                         rst.songs.d.find((s) => s.dsId === sid));
            if(!rsg) {
                rebuildResponseSongs();  //songs not loaded or song changed
                return "Collected. Fetching..."; }
            return jt.tac2html(
                [["div", {cla:"respinstrdiv", id:"respinstrdiv" + sid}],
                 ["div", {cla:"resplinkdiv", id:"resplinkdiv" + sid},
                  [["a", {href:"#editsong",
                          onclick:mdfs("rsp.togSongRespInstr", sid)},
                    [["span", {cla:"respdetcontextspan"}, "Collected"],
                     mgrs.rpt.alelkspan(rsg)]],
                   ["div", {cla:"respactcmtdiv"},
                    mgrs.rpt.songcmtspan(rsg)]]]]); }
        function remapBookmarkResponses () {
            rst.chgs = [];
            rst.recs.forEach(function (rs) {  //recommended songs from SASum
                const bk = rst.bmks.d.find((bk) => ravm(rs, bk, "ab"));
                if(bk) {  //have corresponding Song bookmark
                    const ab = rst.resp.d.acts.find((ab) =>
                        ab.recid === rs.dsId && ab.sngid === bk.dsId);
                    if(!ab) {  //no existing bookmark response action mapping
                        rst.resp.d.acts.push({recid:rs.dsId, bmkid:bk.dsId,
                                              sngid:"", updts:bk.modified});
                        addRMCTN("Added", rs, bk); }
                    else {  //have existing bookmark mapping
                        if(ab.updts < bk.modified) {
                            ab.updts = bk.modified;
                            verifyResponseRebuildTime(ab.updts);
                            addRMCTN("Updated", rs, bk); } } } });
            if(rst.chgs.length) {
                saveUpdatedResponse(); } }
        function rebuildResponseBookmarks () {
            clearTimeout(rst.bmks.tmo);  //reset time if already scheduled
            rst.bmks.tmo = setTimeout(function () {
                const data = {an:authobj.email, at:authobj.token,
                              sbarab:JSON.stringify(
                                  rst.recs.map((s) => ({ar:s.ar, ti:s.ti})))};
                const url = app.util.cb(app.util.dr("/api/bmrkfetch"), data);
                jt.call("GET", url, null,
                        function (bmks) {
                            clearTimeout(rst.bmks.tmo);  //don't refetch
                            rst.bmks.d = bmks;
                            remapBookmarkResponses(); },
                        function (code, errtxt) {
                            jt.log("rebuildResponseBookmarks bmrkfetch fail " +
                                   code + ": " + errtxt); }); }, 100); }
        function responseBookmarkDisplay (bmkid) {
            const bmk = (rst.bmks.d && rst.bmks.d.find &&
                         rst.bmks.d.find((b) => b.dsId === bmkid));
            if(!bmk) {
                rebuildResponseBookmarks();  //bmks not loaded or bmk deleted
                return "Bookmarked. Fetching..."; }
            return jt.tac2html(
                [["div", {cla:"respdetdiv", id:"respdetdiv" + bmkid}],
                 ["div", {cla:"resplinkdiv", id:"resplinkdiv" + bmkid},
                  [["a", {href:"#editbookmark",
                          onclick:mdfs("rsp.editBookmark", bmkid)},
                    [["span", {cla:"respdetcontextspan"}, "Bookmarked"],
                     ["span", {cla:"respbmkbmtspan"}, bmk.bmt],
                     ["span", {cla:"respbmkcsspan"}, bmk.cs]]],
                   ["div", {cla:"respactcmtdiv"},
                    ["span", {cla:"isdntspan"}, bmk.nt]]]]]); }
        function loadSongsAndBookmarksIfNeeded () {
            if(!rst.bmks.d) {  //bookmarks not checked yet
                rebuildResponseBookmarks(); }
            if(!rst.songs.d) {
                rebuildResponseSongs(); } }
        function redrawResponseControls () {
            resetRespIfStale();
            rst.recs.forEach(function (s) {
                var html = "unknown rec resp";
                if(!authobj) {  //not signed in
                    html = noaccResponseAction(s); }
                else if(authobj.dsId === rundata.aid) { //recommending listener
                    html = ""; }
                else if(!rst.resp.d) {  //response not fetched yet
                    fetchResponse();  //calls back to here after fetching
                    html = "getting your responses..."; }
                else {  //responding visitor
                    loadSongsAndBookmarksIfNeeded();
                    const frp = (rst.resp.d && rst.resp.d.acts &&
                                 rst.resp.d.acts.find &&
                                 rst.resp.d.acts.find((a) =>
                                     a.recid === s.dsId));
                    if(!frp) {
                        html = noResponseAction(s); }
                    else if(frp.sngid) {  //in collection
                        html = responseSongDisplay(frp.sngid); }
                    else if(frp.bmkid) {
                        html = responseBookmarkDisplay(frp.bmkid); } }
                jt.out("srespdiv" + s.dsId, html); }); }
        function myListenerPageLink () {
            var html = "";
            if(authobj && authobj.digname && authobj.dsId !== rundata.aid) {
                const url = "/listener/" + authobj.digname;
                html = jt.tac2html(
                    ["a", {href:url,
                           onclick:"window.open('" + url + "');return false"},
                     [["img", {cla:"featureico", src:"/img/skip.png"}],
                      url]]); }
            return html; }
        function postSignInRebuild () {
            mgrs.rpt.endCuration(); }  //do a full redisplay of everything.
    return {
        addToQueue: function (sid) {
            if(!rst.bmks.d || !rst.bmks.d.find) {  //unexpected, but don't dupe
                return jt.log("ignoring addToQueue with no rst.bmks.d yet"); }
            app.prof.dispatch("util", "deactivateButton", "add2qb" + sid);
            setTimeout(function () {  //reflect the display updates first
                const s = rst.recs.find((s) => s.dsId === sid);
                const haes = [rundata.digname, sid, rundata.end.slice(0, 10)];
                const bmk = {aid:authobj.dsId, bmt:"Song", ar:s.ar, ab:s.ti,
                             url:app.prof.dispatch("home", "songSearchURL",
                                                   s.ti, s.ab),
                             haf:haes.join(" "), cs:"Pending"};
                const dat = app.prof.dispatch("util", "authdata", bmk);
                jt.call("POST", app.util.dr("/api/updbmrk"), dat,
                        function (/*bkmks*/) {
                            rebuildResponseBookmarks(); },
                        function (code, errtxt) {
                            app.prof.dispatch("util", "activateButton",
                                              "add2qb" + s.dsId);
                            jt.out("profelemdetdiv", "addToQueue updbmrk " +
                                   code + ": " + errtxt); }); }, 100); },
        editBookmark: function (bmkid) {
            jt.byId("resplinkdiv" + bmkid).style.display = "none";
            const bmk = rst.bmks.d.find((b) => b.dsId === bmkid);
            app.prof.dispatch("edb", "editBookmark", bmk, {
                archg:function () { return; },
                donecancel:function () {
                    jt.byId("resplinkdiv" + bmkid).style.display = "block"; },
                donesave:function () {
                    jt.out("respdetdiv" + bmkid, "");
                    jt.byId("resplinkdiv" + bmkid).style.display = "block";
                    jt.out("resplinkdiv" + bmkid, "Rebuilding...");
                    rst.bmks.d = null;
                    rebuildResponseBookmarks(); }},
                              "respdetdiv" + bmkid); },
        togSongRespInstr: function (sid) {
            const idivid = "respinstrdiv" + sid;
            const div = jt.byId(idivid);
            if(!div || !div.innerHTML) {
                jt.out(idivid, "Fetch in Digger search panel to update."); }
            else {
                jt.out(idivid, ""); } },
        requireAccToRespond: function () {
            app.prof.dispatch("gen", "setRequireAccountFunctions",
                              postSignInRebuild, postSignInRebuild);
            app.prof.dispatch("gen", "requireAcc"); },
        redraw: function (sdat) {
            rst.recs = sdat.songs.filter((ignore, i) =>
                (rundata.curate && rundata.curate.rovrs &&
                 rundata.curate.rovrs[i].recommended));
            rst.chgs = [];
            if(!rst.recs.length) { return jt.log("No recommended songs"); }
            jt.out("hrprspan", "Best from my library");
            if(rundata.curate && rundata.curate.rovrs) {
                jt.out("hrprspan", "Best from my library (curated)"); }
            jt.out("reptbodydiv", jt.tac2html(
                [["ul", {cla:"wt20list"}, rst.recs.map((s) =>
                    ["li",
                     ["div", {cla:"wt20itemdiv"},
                      ["span", {cla:"wtidspan", id:"wtidspan" + s.dsId},
                       mgrs.rpt.songDispHTML(s)]]])],
                ["div", {id:"mylistenerpagelinkdiv"}, myListenerPageLink()]]));
            jt.out("aelrangediv", "");
            jt.out("repsongtotaldiv", "");
            redrawResponseControls(); }
    };  //end mgrs.rsp returned functions
    }());


    //The previous curated reference manager provides information on prior
    //curated weekly summary mentions by artist and title.
    mgrs.pcr = (function () {
        const rd = {currsas:null, prevsas:null, ars:{}, artis:{}};
        function artikey (song) { return song.ar + song.ti; }
        function findWeeksBackMention (mf) {
            const wkidx = rd.prevsas.findIndex((sas) =>
                sas.recsongs.find(mf));
            return (wkidx + 1) * -1; }  //not found:0, -1 last week...
        function updateArsArtisRefs () {
            rd.prevsas.forEach(function (sasum) {
                sasum.recsongs = [];
                if(sasum.curate && sasum.curate.rovrs) {
                    sasum.curate.rovrs.forEach(function (o, i) {
                        if(o.recommended) {
                            sasum.recsongs.push({
                                ar:sasum.songs[i].ar,
                                ti:sasum.songs[i].ti}); } }); } });
            rd.currsas.songs.forEach(function (song) {
                rd.ars[song.ar] = findWeeksBackMention(
                    (s) => s.ar === song.ar);
                rd.artis[artikey(song)] = findWeeksBackMention(
                    (s) => s.ar === song.ar && s.ti === song.ti); }); }
        function fetchSummariesAndUpdateReferences () {
            const data = {an:authobj.email, at:authobj.token};
            const url = app.util.cb(app.util.dr("/api/sasums"), data);
            jt.call("GET", url, null,
                    function (sasums) {
                        sasums.forEach(function (sa) {
                            mgrs.rpt.deserializeSASum(sa); });
                        rd.currsas = sasums[0];
                        rd.prevsas = sasums.slice(1);
                        updateArsArtisRefs();
                        mgrs.rpt.startCuration(); }, //redisplay
                    function (code, errtxt) {
                        jt.log("pcr.fetchSummariesAndUpdateReferences failed " +
                               code + ": " + errtxt); }); }
    return {
        crefsum: function (song) {
            if(!rd.prevsas) {
                rd.prevsas = ["fetching"];
                fetchSummariesAndUpdateReferences(); }
            if(!rd.ars[song.ar]) {
                return ""; }
            const retval = ("[arc:" + rd.ars[song.ar] + 
                            ", tic:" + rd.artis[artikey(song)] + "]");
            return retval; }
    };  //end mgrs.pcr returned functions
    }());


    //The report manager handles interactive enhancement of the permalink
    //wt20 display. Each permalink wt20 instance is a static web artifact
    //rendered server side for sharing and reference purposes, whether
    //curated or not.
    mgrs.rpt = (function () {
        const sdat = {};
        const dst = {mode:"share", stat:"", tmo:null, gst:0};
        function adjustWeeklyBackgroundColor () {
            if(colorAdjWk) {
                const clrs = {top:{red:0xFF, green:0xC2, blue:0xA4},
                              end:{red:0xFF, green:0x9C, blue:0x6B}};
                Object.keys(clrs).forEach(function (sk) {
                    Object.keys(clrs[sk]).forEach(function (ck) {
                        clrs[sk][ck] = Math.min(
                            255, clrs[sk][ck] * colorAdjWk[ck]); }); });
                const rgbs = Object.keys(clrs).map((sk) =>
                    ("rgb(" + clrs[sk].red + ", " + clrs[sk].green + ", " +
                     clrs[sk].blue) + ")");
                const grad = "linear-gradient(" + rgbs.join(",") + ")";
                jt.byId("sitecontentdiv").style.background = grad; } }
        function searchLinkOC (t1, t2) {
            return "window.open('" +
                app.prof.dispatch("home", "songSearchURL", t1, t2) +
                "');return false"; }
        // function activateListenerLink () {  //no need to wander off elsewhere
        //     const tdiv = jt.byId("reptoplinediv");
        //     tdiv.innerHTML = jt.tac2html(
        //         ["a", {href:app.util.dr("listener/" + tdiv.dataset.dnm)},
        //          tdiv.innerHTML]); }
        function songDescriptionHTML (song) {  //clean any embedded html
            return jt.tac2html(
                ["span", {cla:"isdespan"},
                 [mgrs.rpt.alelkspan(song),
                  ["span", {cla:"wtabspan"},
                   ["a", {href:"#searchalbum",
                          onclick:searchLinkOC(song.ab, song.ar)},
                    song.ab || "Singles"]],
                  mgrs.rpt.songcmtspan(song),
                  ["div", {cla:"srespdiv", id:"srespdiv" + song.dsId}]]]); }
        function songLinkAndDescripHTML (s) {
            return jt.tac2html([["a", {href:"#search",
                                       onclick:searchLinkOC(s.ti, s.ar)},
                                 [["span", {cla:"wtarspan"}, s.ar],
                                  ["span", {cla:"wtartisepspan"}, " - "],
                                  ["span", {cla:"wttispan"}, s.ti]]],
                                " " + songDescriptionHTML(s)]); }
        function activateSongLinks () {  //initialize standard report display
            if(!rundata) { return jt.log("rpt: rundata not available"); }
            if(!rundata.songs || !rundata.songs.length) {
                return jt.log("rpt: no songs available"); }
            sdat.songs = JSON.parse(rundata.songs);
            if(isCurated()) {
                sdat.songs.forEach(function (s, i) {  //use curated text
                    var text = rundata.curate.rovrs[i].text;
                    if(text) {  //have specified value
                        s.nt = text; } }); }
            sdat.songs.forEach(function (s) {
                const span = jt.byId("wtidspan" + s.dsId);
                if(span) {
                    span.innerHTML = songLinkAndDescripHTML(s); } }); }
        function adjustReportDisplay () {
            const ricd = jt.byId("reportinnercontentdiv");
            if(ricd && ricd.offsetWidth > 600) {
                ricd.style.display = "table";
                ricd.style.minWidth = "600px";
                ricd.style.maxWidth = "600px";
                ricd.style.margin = "0px auto"; } }
        function redrawCurationControls () {
            var recs = rundata.curate.rovrs;
            if(!recs || recs.length !== sdat.songs.length) {
                recs = sdat.songs.map((s) => ({recommended:"",
                                               text:s.nt}));
                rundata.curate.rovrs = recs; }
            jt.out("reptbodydiv", jt.tac2html(
                ["div", {id:"songrecsdiv"}, recs.map((r, i) => jt.tac2html(
                    ["div", {id:"recdiv" + i, cla:"songrecdiv"},
                     [["div", {id:"recbulletdiv" + i, cla:"recbulletdiv"},
                       ["input", {type:"checkbox", id:"rcb" + i,
                                  checked:jt.toru(r.recommended),
                                  onclick:mdfs("rpt.curationChange",
                                               "event", i)}]],
                      ["div", {id:"recinfodiv" + i, cla:"recinfodiv"},
                       [["div", {id:"rsongidentdiv" + i, cla:"rsongidentdiv"},
                         [["span", {cla:"recarspan"}, sdat.songs[i].ar],
                          " - ",
                          ["span", {cla:"rectispan"}, sdat.songs[i].ti],
                          ["span", {cla:"wkcmspan"},
                           mgrs.pcr.crefsum(sdat.songs[i])]]],
                        ["div", {id:"rcmtinstdiv" + i, cla:"rcmtinstdiv"}],
                        ["div", {id:"rcmtdiv" + i, cla:"rcmtdiv",
                                 contentEditable:"plaintext-only",
                                 onfocus:mdfs("rpt.showCmtInstr", i, true),
                                 onblur:mdfs("rpt.showCmtInstr", i, false),
                                 oninput:mdfs("rpt.curationChange",
                                              "event", i)},
                         r.text]]]]]))])); }
        function isCurated () {
            if(!rundata.curate) { return false; }
            if(typeof rundata.curate === "string") {
                rundata.curate = JSON.parse(rundata.curate); }
            const rovrs = rundata.curate.rovrs;  //recs overlay songs
            return (rovrs && rovrs.find((r) => r.recommended)); }
        function rptRedrawInteractive () {
            if(!rundata) { return jt.log("No data available"); }
            const acc = app.login.getAuth();
            //display "Add as friend" link in top area if not self
            app.prof.dispatch("frnd", "initFriendManagement",
                              "reptopactiondiv", {dsId:rundata.aid,
                                                  digname:rundata.digname},
                              rptRedrawInteractive);
            if(acc && acc.digname === rundata.digname) {  //listener
                if(dst.mode === "curating") {
                    jt.out("reptopactiondiv", jt.tac2html(
                        ["button", {type:"button",
                                    onclick:mdfs("rpt.endCuration")},
                         "Done"]));
                    redrawCurationControls(); }
                else {  //not curating yet, provide a button to start
                    jt.out("reptopactiondiv", jt.tac2html(
                        ["button", {type:"button",
                                    onclick:mdfs("rpt.startCuration")},
                         "Curate"]));
                    mgrs.rsp.redraw(sdat); } }  //show visitor view
            else {  //visitor
                if(isCurated()) {  //if not curated then wt20 display stays
                    mgrs.rsp.redraw(sdat); } } }
        function saveCuration () {  //background write, no UI interference
            clearTimeout(dst.tmo);  //reset time if already waiting
            dst.tmo = setTimeout(function () {
                dst.tmo = null;
                const pobj = {curate:JSON.stringify(rundata.curate),
                              endts:rundata.end};
                const dat = app.prof.dispatch("util", "authdata", pobj);
                jt.call("POST", app.util.dr("/api/updqr8"), dat,
                        function (sasums) {
                            dst.tmo = null;
                            const sasum = mgrs.rpt.deserializeSASum(sasums[0]);
                            //rundata.curate is already updated from editing
                            rundata.modified = sasum.modified; },
                        function (code, errtxt) {
                            clearTimeout(dst.tmo);  //avoid retrying
                            jt.log("saveCuration failed " + code + 
                                   ": " + errtxt); }); }, 2400); }
        function refetchSongs (postfetchcbf) {
            if(Date.now() - dst.gst < 2 * 60 * 1000) {
                return; }  //already got songs recently
            dst.gst = Date.now();  //no tight loop repeat calls regardless
            //using POST to try and avoid getting improperly cached results
            const pobj = {songids:JSON.stringify(sdat.map((s) => s.dsId))};
            const dat = app.prof.dispatch("util", "authdata", pobj);
            jt.call("POST", app.util.dr("/api/getsongs"), dat,
                    function (songs) {
                        sdat.songs = sdat.songs.map((d) =>
                            songs.find((s) => s.dsId === d.dsId));
                        if(postfetchcbf) {
                            postfetchcbf(); } },
                    function (code, errtxt) {
                        jt.log("refetchSongs failed " + code +
                               ": " + errtxt); }); }
        function updateSongTextIfChanged (idx) {
            var text = rundata.curate.rovrs[idx].text;
            if(text && sdat.songs[idx].nt !== text) {
                sdat.songs[idx].nt = text;
                const pobj = {songs:JSON.stringify([sdat.songs[idx]])};
                const dat = app.prof.dispatch("util", "authdata", pobj);
                jt.call("POST", app.util.dr("/api/savesongs"), dat,
                        function (songs) {
                            const s = songs[0];
                            jt.log("updated song[" + idx + "] " + s.ti);
                            sdat.songs[idx] = s; },
                        function (code, errtxt) {
                            jt.log("updateSongTextIfChanged failed " + code +
                                   ": " + errtxt);
                            refetchSongs(function () {
                                updateSongTextIfChanged(idx); }); }); } }
    return {
        deserializeSASum: function (sasum) {
            const jfs = ["songs", "easiest", "hardest", "chillest", "ampest",
                         "curate"];
            jfs.forEach(function (jf) {
                if(sasum[jf] && typeof sasum[jf] === "string") {
                    sasum[jf] = JSON.parse(sasum[jf]); } });
            return sasum; },
        alelkspan: function (song) {
            return jt.tac2html(
                ["span", {cla:"alelkspan"},
                 [["span", {cla:"isdelaspan"},
                   [["img", {src:app.util.dr("img/compstar.png")}], song.al]],
                  ["span", {cla:"isdelaspan"},
                   [["img", {src:app.util.dr("img/lightning.png")}], song.el]],
                  ["span", {cla:"isdekwspan"}, song.kws]]]); },
        songcmtspan: function (song) {
            const doc = new DOMParser().parseFromString(song.nt, "text/html");
            const nt = doc.body.textContent || song.nt || "";
            return jt.tac2html(
                ["span", {cla:"isdntspan"},  //safe comment text
                 app.player.dispatch("cmt", "hasComment", {"nt":nt})]); },
        songDispHTML: songLinkAndDescripHTML,
        startCuration: function () {
            if(!rundata.curate) {
                rundata.curate = {inits:new Date().toISOString()}; }
            dst.mode = "curating";
            rptRedrawInteractive();
            saveCuration(); },
        endCuration: function () {
            dst.mode = "share";  //curation updates already saved
            rptRedrawInteractive(); },
        curationChange: function (ignore/*event*/, idx) {
            const checked = jt.byId("rcb" + idx).checked;
            if(checked && !rundata.curate.rovrs[idx].recommended) {
                jt.byId("rcmtdiv" + idx).focus(); }
            const rcmd = (checked? new Date().toISOString() : "");
            const text = jt.byId("rcmtdiv" + idx).innerHTML;
            rundata.curate.rovrs[idx].recommended = rcmd;
            rundata.curate.rovrs[idx].text = text;
            saveCuration(); },
        showCmtInstr: function (i, disp) {
            var instr = ("How would you describe this song?" +
                         " Why is it meaningful to you?");
            if(!disp) {  //blur
                instr = "";
                updateSongTextIfChanged(i); }
            jt.out("rcmtinstdiv" + i, instr); },
        initialize: function () {
            adjustWeeklyBackgroundColor();
            jt.byId("hubaccountcontentdiv").style.display = "none";
            activateSongLinks();
            app.prof.dispatch("home", "wt20init", sdat.songs);
            adjustReportDisplay();
            mgrs.hua.initDisplay();
            mgrs.hua.registerPostSignInCBF(rptRedrawInteractive);
            app.pdat.addApresDataNotificationTask("rptRedrawInteractive",
                                                  rptRedrawInteractive); }
    };  //end mgrs.rpt returned functions
    }());


    //The general manager handles top level page setup and actions
    mgrs.gen = (function () {
        function activateOverlayDisplayForNavBarElements () {
            const contactdiv = jt.byId("contactdiv");
            if(contactdiv) {
                Array.from(contactdiv.children).forEach(function (a) {
                    jt.on(a, "click", function (event) {
                        jt.evtend(event);
                        const sd = jt.byId("docdispxdiv");
                        if(sd) {
                            sd.scrollIntoView(); }
                        app.docs.displayDoc("hpgoverlaydiv",
                                            event.target.href); }); }); }
            app.overlaydiv = "hpgoverlaydiv"; }
    return {
        initialize: function () {
            activateOverlayDisplayForNavBarElements();
            app.svc.init("web");
            if(app.startPath.startsWith("/listener") ||
               app.startPath.startsWith("/bookmarks")) {
                return app.prof.init(); }
            if(app.startPath.startsWith("/plink")) {
                return mgrs.rpt.initialize(); }
            switch(app.startPath) {
            case "/iosappstore": return mgrs.mmd.iosappstore();
            //case "/account": return mgrs.had.display();
            case "/beta": return mgrs.btp.display();
            //case "/songfinder": return mgrs.sgf.display();
            //case "/digger": return app.boot.initDiggerModules();
            default: jt.log("Standard site homepage display"); }
            //setTimeout(mgrs.mrq.runMarquee, 12000);
            //mgrs.sld.runSlideshow();
            //setTimeout(mgrs.dld.displayInterstitial, 1200);
            setTimeout(mgrs.annc.display, 4200);
            mgrs.hua.initDisplay(); },
        scrollToTopOfContent: function () {
            const div = jt.byId("sitecontentdiv");
            div.scrollTo({top:0, left:0, behavior:"smooth"}); }
    };  //end mgrs.gen returned functions
    }());


return {
    init: function () { mgrs.gen.initialize(); },
    getAuth: function () { return authobj; },
    dldet: function (event) { return mgrs.dld.detail(event); },
    closeDLOver: function () { return mgrs.dld.closeOverlay(); },
    scrollToTopOfContent: function () { mgrs.gen.scrollToTopOfContent(); },
    dispatch: function (mgrname, fname, ...args) {
        return mgrs[mgrname][fname].apply(app.login, args); }
};  //end of returned functions
}());
