export const CSS = `
:host{all:initial;display:block;position:relative;width:100%;aspect-ratio:var(--vsl-aspect,16/9);
font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;container-type:inline-size;-webkit-tap-highlight-color:transparent}
.stage{position:absolute;inset:0;overflow:hidden;background:#000}
.stage.sized{position:relative;inset:auto;width:100%}
:host(:fullscreen){width:100vw;height:100vh;aspect-ratio:auto}
:host(:fullscreen) .stage{position:absolute;inset:0;width:auto;aspect-ratio:auto!important}
:host(:fullscreen) .below{display:none}
[hidden]{display:none!important}
*{box-sizing:border-box;margin:0}
button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer}
button:focus-visible,input:focus-visible{outline:3px solid #fff;outline-offset:2px}
video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}
.surface{position:absolute;inset:0;width:100%;height:100%}
.surface:focus-visible{outline-offset:-4px}
.overlay{position:absolute;inset:0;display:flex;padding:4%;justify-content:center;pointer-events:none}
.overlay>*{pointer-events:auto}
.center{align-items:center}.top{align-items:flex-start}.bottom{align-items:flex-end}
.shade{background:rgba(0,0,0,.72);pointer-events:auto}
svg{width:1em;height:1em;fill:currentColor;display:block}
.invite{display:flex;flex-direction:column;align-items:center;gap:6px;max-width:90%;padding:clamp(12px,3.5cqw,26px) clamp(18px,5cqw,40px);
border-radius:12px;background:var(--vsl-color);color:var(--vsl-ink);text-align:center}
.invite svg{font-size:clamp(34px,9cqw,68px);animation:pulse 1.6s ease-in-out infinite}
.title{font-size:clamp(15px,3cqw,22px);font-weight:700;line-height:1.3}
.subtitle{font-size:clamp(13px,2.4cqw,17px);line-height:1.3}
.big{display:grid;place-items:center;width:clamp(64px,16cqw,104px);height:clamp(64px,16cqw,104px);border-radius:50%;
background:var(--vsl-color);color:var(--vsl-ink);font-size:clamp(34px,9cqw,56px)}
.resume{display:flex;flex-direction:column;gap:10px;width:min(340px,100%);text-align:center}
.primary,.secondary{min-height:44px;padding:8px 16px;border-radius:8px;font-size:15px;font-weight:600}
.primary{background:var(--vsl-color);color:var(--vsl-ink)}
.secondary{background:rgba(255,255,255,.16)}
.bar{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;gap:2px;padding:20px 8px 4px;
background:linear-gradient(transparent,rgba(0,0,0,.72));pointer-events:none}
.bar>*{pointer-events:auto}
.control{display:grid;place-items:center;min-width:44px;height:44px;font-size:15px;font-weight:600}
.control svg{font-size:24px}
.space{flex:1;pointer-events:none}
.time{padding:0 8px;font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
.track{flex:1;min-width:40px;height:44px;margin:0 6px;appearance:none;-webkit-appearance:none;background:none;cursor:pointer}
.track::-webkit-slider-runnable-track{height:5px;border-radius:3px;background:linear-gradient(to right,var(--vsl-color) var(--done,0%),rgba(255,255,255,.35) var(--done,0%))}
.track::-moz-range-track{height:5px;border-radius:3px;background:rgba(255,255,255,.35)}
.track::-moz-range-progress{height:5px;border-radius:3px;background:var(--vsl-color)}
.track::-webkit-slider-thumb{-webkit-appearance:none;width:15px;height:15px;margin-top:-5px;border-radius:50%;background:#fff}
.track::-moz-range-thumb{width:15px;height:15px;border:0;border-radius:50%;background:#fff}
.inside,.below{display:flex;flex-direction:column;align-items:center;gap:12px}
.inside{position:absolute;left:4%;right:4%;bottom:60px;pointer-events:none}
.inside>*{pointer-events:auto}
.cta{display:flex;align-items:center;justify-content:center;max-width:100%;min-height:52px;padding:12px 28px;border-radius:10px;
background:var(--cta);color:var(--cta-ink);font-size:clamp(16px,4cqw,22px);font-weight:700;line-height:1.25;text-align:center;text-decoration:none;overflow-wrap:anywhere}
.inside .cta{font-size:clamp(15px,3.2cqw,20px);min-height:44px;padding:8px 22px}
.below .cta:not([hidden]){margin-top:16px}.below .cta:not([hidden])~.cta{margin-top:0}
.cta:hover{filter:brightness(1.08)}
.cta:focus-visible{outline:3px solid currentColor;outline-offset:-6px}
.cta.pulse{animation:beat 1.8s ease-in-out infinite}
@keyframes beat{50%{transform:scale(1.035)}}
@keyframes pulse{50%{opacity:.55}}
@media (prefers-reduced-motion:reduce){.invite svg,.cta.pulse{animation:none}}
`;
