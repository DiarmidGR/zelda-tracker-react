import { icon } from "@fortawesome/fontawesome-svg-core";
import type {
  IconDefinition,
  IconLookup,
  IconParams,
} from "@fortawesome/fontawesome-svg-core";

export interface FaIconOptions {
  /** Extra classes carried onto the svg (e.g. "fa-spin", "fa-3x"). */
  classes?: string[];
  /** Tooltip text, rendered as a title attribute on the svg. */
  title?: string;
}

/**
 * Renders a FontAwesome icon as an inline SVG element.
 *
 * Replaces the `<i class="fas fa-x">` + `dom.watch()` pattern: the watcher
 * attaches a MutationObserver to the whole document and rescans the mutated
 * subtree for every insertion batch. On the map, hundreds of marker and tile
 * insertions happen per zoom and each batch paid for a querySelectorAll scan
 * (~100ms of main-thread time per zoom sequence, measured). Rendering the SVG
 * explicitly at creation avoids all of that scanning; the element produced is
 * the same one the watcher would have generated (same classes and attributes,
 * minus its bookkeeping).
 */
export function createFaIcon(
  definition: IconDefinition,
  options: FaIconOptions = {}
): SVGElement {
  // icon() accepts a full definition at runtime; the .d.ts only advertises
  // IconName | IconLookup, hence the cast.
  const params: IconParams = {};
  if (options.classes) {
    params.classes = options.classes;
  }
  if (options.title != undefined) {
    // title must go through attributes: render() ignores params.title, and
    // a title attribute also suppresses the aria-hidden="true" default (same
    // as the watcher's output, which copied title off the original element).
    params.attributes = { title: options.title };
  }
  const result = icon(definition as IconLookup, params);
  const template = document.createElement("template");
  template.innerHTML = result.html[0];
  return template.content.firstElementChild as SVGElement;
}