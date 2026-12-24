"use client";

export function ChoosePhoto({ sample = true }: { sample?: boolean }) {
  return (
    <div className="choose">
      <button className="primary" onClick={() => document.getElementById("photo")?.click()}>
        Choose a photo
      </button>
      {sample && (
        <button className="link" onClick={() => window.dispatchEvent(new Event("glyphly:sample"))}>
          Try it with this sheet
        </button>
      )}
    </div>
  );
}
