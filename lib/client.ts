import type { FontItem, SavedFont, Sheet } from "./types";

const MAX_SIDE = 2400;

async function post(url: string, form: FormData) {
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", body: form });
  } catch {
    throw new Error("Can’t reach Glyphly. Check your connection and try again.");
  }
  if (response.ok) return response;
  const body = await response.json().catch(() => null);
  throw new Error(body?.error || "Something went wrong. Try again.");
}

/** Phone photos are far bigger than tracing needs, so shrink them before they leave the browser. */
export async function prepare(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("That file couldn’t be opened as a photo.");
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  // Anything this browser can open is welcome; the server only has to know three formats.
  if (scale === 1 && file.size < 4_000_000 && /^image\/(png|jpeg|webp)$/.test(file.type)) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("That photo couldn’t be resized."))),
      "image/jpeg",
      0.92,
    ),
  );
}

export async function findLetters(photo: Blob): Promise<Sheet> {
  const form = new FormData();
  form.append("image", photo);
  return (await post("/api/segment", form)).json();
}

export async function readLetters(photo: Blob, count: number): Promise<string> {
  const form = new FormData();
  form.append("image", photo);
  form.append("count", String(count));
  return (await (await post("/api/analyze", form)).json()).characters;
}

export async function buildFont(photo: Blob, items: FontItem[], name: string, spacing: number): Promise<Blob> {
  const form = new FormData();
  form.append("image", photo);
  form.append("items", JSON.stringify(items));
  form.append("name", name);
  form.append("spacing", String(spacing));
  return (await post("/api/font", form)).blob();
}

export function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "My lettering"}.ttf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

// Saved fonts live in this browser only.
function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("glyphly", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("fonts", { keyPath: "id" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction("fonts", mode);
      const request = action(transaction.objectStore("fonts"));
      transaction.oncomplete = () => {
        open.result.close();
        resolve(request.result);
      };
      transaction.onerror = transaction.onabort = () => {
        open.result.close();
        reject(transaction.error);
      };
    };
  });
}

export const listFonts = () =>
  run<SavedFont[]>("readonly", (store) => store.getAll()).then((all) => all.sort((a, b) => b.created - a.created));
export const saveFont = (font: SavedFont) => run("readwrite", (store) => store.put(font));
export const removeFont = (id: string) => run<undefined>("readwrite", (store) => store.delete(id));
