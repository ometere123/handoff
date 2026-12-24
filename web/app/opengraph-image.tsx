import {ImageResponse} from "next/og";

export const alt = "Handoff: help someone without putting their name on a list";
export const size = {width: 1200, height: 630};
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#f3ede2", color: "#221c15", padding: 80}}>
        <div style={{display: "flex", fontSize: 40, color: "#bd3a12"}}>Handoff</div>
        <div style={{display: "flex", fontSize: 76, lineHeight: 1.12, maxWidth: 900}}>
          Help someone without putting their name on a list.
        </div>
        <div style={{display: "flex", gap: 14}}>
          {Array.from({length: 10}, (_, i) => (
            <div key={i} style={{display: "flex", width: 90, height: 62, borderRadius: 8, background: i === 3 ? "#bd3a12" : "#fbf7ef", border: "2px solid #dbcfba"}} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}
