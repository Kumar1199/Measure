import type { View } from "@/lib/types";
import { viewLabels } from "@/lib/measurementCatalog";

// Deliberate vector diagrams: pose and framing stay crisp on every screen.
export function PoseExample({view, compact=false}:{view:View;compact?:boolean}) {
  const side=view==="side",back=view==="back",arm=view==="arm";
  const arms = side ? "M151 98 L183 135 L193 176" : back ? "M121 98 L111 153 L113 204 M179 98 L189 153 L187 204" : arm ? "M121 98 L95 150 L55 184 M179 98 L189 153 L187 204" : "M121 98 L87 145 L61 191 M179 98 L213 145 L239 191";
  return <figure className={`pose-example ${compact?"compact":""}`}>
    <svg viewBox="0 0 300 330" role="img" aria-label={`${viewLabels[view]} sample standing position`}>
      <rect x="15" y="9" width="270" height="308" rx="12" fill="#172219" stroke="#718066" strokeDasharray="5 5" />
      <ellipse cx="150" cy="298" rx="74" ry="9" fill="#34462d" />
      <g stroke="#c9ddbd" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d={side?"M151 88 L150 195":"M150 84 L150 193"} strokeWidth={side?"30":"53"} />
        <path d={arms} />
        <path d={side?"M147 194 L142 246 L130 292 M156 195 L172 243 L187 291":"M135 193 L129 244 L121 292 M165 193 L171 244 L179 292"} />
      </g>
      <ellipse cx={side?"151":"150"} cy="55" rx={side?"18":"23"} ry="28" fill="#c9ddbd" />
      {side?<path d="M166 49 L177 59 L167 65" fill="#c9ddbd"/>:!back?<g fill="#263522"><circle cx="142" cy="52" r="2"/><circle cx="158" cy="52" r="2"/><path d="M144 65 Q150 69 156 65" stroke="#263522" fill="none"/></g>:<path d="M150 86 V185" stroke="#6c8464" strokeWidth="2" strokeDasharray="4 4"/>}
      {back&&<path d="M121 98 H179" stroke="#efbd78" strokeWidth="3"/>}
      {arm&&<path d="M121 98 L95 150 L55 184" stroke="#efbd78" strokeWidth="3"/>}
      {!back&&!arm&&<path d={side?"M137 114 H166":"M124 114 H176"} stroke="#efbd78" strokeWidth="3"/>}
      <text x="150" y="29" fill="#f1ce91" textAnchor="middle" fontSize="11">{back?"BACK TO CAMERA":side?"TURN 90°":arm?"BEND SIDEWAYS, NOT TOWARD LENS":"FACE CAMERA · ARMS APART"}</text>
      <text x="150" y="315" fill="#d5e6cd" textAnchor="middle" fontSize="11">HEAD AND BARE FEET INSIDE FRAME</text>
    </svg>
    {!compact&&<figcaption>{viewLabels[view]} pose example · {side?"Near arm forward, clear of torso; separate legs slightly.":back?"Shoulders square and relaxed.":arm?"The illustrated arm appears on the opposite side in your mirrored preview.":"Relax shoulders; breathe normally."}</figcaption>}
  </figure>;
}
