"use client";

/** Opens one of the sheets in public/. `from` is the picture of it that travels into the workshop. */
export function trySample(name: string, from: HTMLElement | null) {
  window.dispatchEvent(new CustomEvent("glyphly:sample", { detail: { src: `/${name}-sheet.webp`, from } }));
}

export function ChoosePhoto({ sample = true }: { sample?: boolean }) {
  return (
    <div className="choose">
      <button className="primary" onClick={() => document.getElementById("photo")?.click()}>
        Choose a photo
      </button>
      {sample && (
        <button className="link" onClick={() => trySample("sample", document.querySelector<HTMLElement>(".sheet"))}>
          Try it with this sheet
        </button>
      )}
    </div>
  );
}
