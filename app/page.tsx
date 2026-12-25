import { Results } from "@/components/results";
import { Suspense } from "react";
import { Footer } from "@/components/footer";
import { Nav } from "@/components/nav";
import { MotionRoot } from "@/components/scroll";
import { Journey, type FlyingLetter } from "@/components/journey";
import { Workshop } from "@/components/workshop";
import sample from "./sample.json";

const { shapes, width, height, characters } = sample;

/** Where each letter of the closing words lands. No letter repeats, so each one can fly in from the sheet. */
const GROW = 1.6;
function arrange(lines: string[]): FlyingLetter[] {
  let order = 0;
  return lines.flatMap((line, row) => {
    let x = 70;
    return Array.from(line).flatMap((char) => {
      if (char === " ") {
        x += 100;
        return [];
      }
      const index = characters.indexOf(char);
      const shape = shapes[index];
      const letter = {
        index,
        x: shape.x,
        y: shape.y,
        h: shape.h,
        dx: Math.round(x - shape.x),
        dy: 720 + row * 390 - (shape.y + shape.h),
        order: order++,
      };
      x += shape.w * GROW + 28;
      return [letter];
    });
  });
}

const letters = arrange(["MAKE IT", "YOURS"]);

/** The inside of the O once it has landed: the opening the view passes through. */
const o = letters.find((letter) => characters[letter.index] === "O")!;
const oWide = shapes[o.index].w * GROW;
const hole = {
  x: o.x + o.dx + oWide / 2,
  y: o.y + o.h + o.dy - (o.h * GROW) / 2,
  rx: oWide * 0.38,
  ry: o.h * GROW * 0.38,
};

export default function Page() {
  return (
    <MotionRoot>
      <svg width="0" height="0" className="defs" aria-hidden="true">
        <defs>
          {shapes.map((shape, index) => (
            <path key={index} id={`glyph-${index}`} d={shape.path} pathLength={1} />
          ))}
        </defs>
      </svg>
      <Nav />
      <main>
        <Journey width={width} height={height} count={shapes.length} scale={GROW} letters={letters} hole={hole} />
        {/* Each boundary starts up on its own, so no single task holds up the page. */}
        <Suspense>
          <Results />
        </Suspense>
        <Suspense>
          <Workshop sampleCharacters={characters} />
        </Suspense>
      </main>
      <Suspense>
        <Footer />
      </Suspense>
    </MotionRoot>
  );
}
