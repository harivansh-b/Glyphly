import { maker } from "@/lib/site";
import { Hand, Letters } from "./scroll";

/** Where the sheet of paper ends up. Two lines: the tagline, written then typed, and who made it. */
export function Footer() {
  return (
    <footer className="ending" id="end">
      <div className="closing" data-paper="">
        <p className="tagline">
          <Hand>Write it once.</Hand>{" "}
          <span className="keys">
            <Letters>Type it forever.</Letters>
          </span>
        </p>
      </div>
      <div className="credit">
        <p>Made by {maker.name}</p>
        <ul>
          {maker.links.map((link) => (
            <li key={link.label}>
              <a href={link.url} target="_blank" rel="noopener noreferrer">
                <svg viewBox={`0 0 ${link.box} ${link.box}`} aria-hidden="true">
                  <path d={link.icon} />
                </svg>
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
