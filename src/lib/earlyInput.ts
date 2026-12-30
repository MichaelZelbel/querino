// A page is server-rendered, so a visitor sees (and can touch) the controls a moment before React
// has attached its handlers to them. Without this, that first click did nothing (Discover tabs,
// Copy Prompt, download, send, sort, theme, the phone menu) and the first text typed into a search
// box stayed on screen but never reached the page's state, so the list was not filtered.
//
// EARLY_INPUT_SCRIPT runs inline in <head>, before anything else, and until the page has hydrated:
//  - remembers the last value typed into each text box, and Enter pressed in one;
//  - holds a click on a button (or a role=tab, switch, menu item and the like) and a form submit
//    (the click's own default is stopped, so a submit button cannot reload the page);
//  - links are left alone: a link works as plain HTML.
// RootComponent calls window.__qEarly.flush() once it has mounted, which feeds all of it to the
// handlers that now exist, in the order it happened. Replaying a click sends the whole pointer
// sequence because Radix's tabs and menus act on pointer-down, not on click.

export const EARLY_INPUT_SCRIPT = `(function(){
var w=window,D=document,vals=[],acts=[],done=false;
var CLICKABLE='button,[role="tab"],[role="button"],[role="menuitem"],[role="switch"],[role="checkbox"],[role="option"],[role="radio"],summary';
function textual(t){if(!t||!t.tagName)return false;if(t.tagName==="TEXTAREA")return true;if(t.tagName!=="INPUT")return false;
return /^(text|search|email|url|tel|password|number|)$/i.test(t.getAttribute("type")||"")}
function remember(t){for(var i=0;i<vals.length;i++)if(vals[i].el===t){vals[i].v=t.value;return}vals.push({el:t,v:t.value})}
function onInput(e){if(done||!e.isTrusted||!textual(e.target))return;remember(e.target)}
function onClick(e){if(done||!e.isTrusted||!e.target||!e.target.closest)return;
var b=e.target.closest(CLICKABLE);if(!b||b.disabled||b.getAttribute("aria-disabled")==="true"||b.closest("a[href]"))return;
if(b.tagName==="BUTTON"&&b.form&&(b.type==="submit"||!b.getAttribute("type")))e.preventDefault();
acts.push({k:"click",el:b})}
function onSubmit(e){if(done||!e.isTrusted)return;e.preventDefault();acts.push({k:"submit",el:e.target})}
function onKey(e){if(done||!e.isTrusted||e.key!=="Enter"||!textual(e.target)||e.target.form)return;acts.push({k:"enter",el:e.target})}
var o={capture:true};
D.addEventListener("input",onInput,o);D.addEventListener("click",onClick,o);D.addEventListener("submit",onSubmit,o);D.addEventListener("keydown",onKey,o);
function setValue(el,v){var p=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
var s=Object.getOwnPropertyDescriptor(p,"value").set;
// two steps, so the framework sees a change whatever value it last recorded for the box
s.call(el,"");el.dispatchEvent(new Event("input",{bubbles:true}));
s.call(el,v);el.dispatchEvent(new Event("input",{bubbles:true}))}
function press(el){var ev=function(T,n,i){return new T(n,{bubbles:true,cancelable:true,composed:true,button:0,buttons:i,pointerType:"mouse",isPrimary:true,view:w})};
if(w.PointerEvent)el.dispatchEvent(ev(PointerEvent,"pointerdown",1));
el.dispatchEvent(ev(MouseEvent,"mousedown",1));
if(w.PointerEvent)el.dispatchEvent(ev(PointerEvent,"pointerup",0));
el.dispatchEvent(ev(MouseEvent,"mouseup",0));
el.dispatchEvent(ev(MouseEvent,"click",0))}
w.__qEarly={flush:function(){if(done)return;done=true;
D.removeEventListener("input",onInput,o);D.removeEventListener("click",onClick,o);D.removeEventListener("submit",onSubmit,o);D.removeEventListener("keydown",onKey,o);
var v=vals,a=acts;vals=[];acts=[];
for(var i=0;i<v.length;i++){var e=v[i].el;if(e.isConnected)try{setValue(e,v[i].v)}catch(x){}}
for(var j=0;j<a.length;j++){var t=a[j].el;if(!t.isConnected)continue;
try{if(a[j].k==="click")press(t);else if(a[j].k==="submit")(t.requestSubmit?t.requestSubmit():t.submit());
else t.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",code:"Enter",keyCode:13,bubbles:true,cancelable:true}))}catch(x){}}}}
})();`;
