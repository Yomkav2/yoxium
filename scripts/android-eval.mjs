// Evaluate a diagnostic expression in the debug APK's own WebView.
// adb forward tcp:9222 localabstract:webview_devtools_remote_<app-pid>
const expression = process.argv[2];
if (!expression) throw new Error('Pass an expression; debug APK and adb port forwarding are required');
const pages = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = pages.find(p => /^https?:\/\/tauri\.localhost/.test(p.url));
if (!page) throw new Error('Yoxium WebView is not running');
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
const result = await new Promise((resolve,reject)=> {
 const timer=setTimeout(()=>reject(new Error('WebView evaluation timed out')),30000);
 socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id===1){clearTimeout(timer);resolve(m);}};
 socket.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
});
socket.close();
if(result.error || result.result?.exceptionDetails) {console.error(JSON.stringify(result));process.exitCode=1;}
else console.log(JSON.stringify(result.result.result.value ?? result.result.result.description));
