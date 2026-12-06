import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import { SplitText } from "gsap/SplitText";
import { CustomEase } from "gsap/CustomEase";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, Flip, DrawSVGPlugin, ScrambleTextPlugin, SplitText, CustomEase, ScrollToPlugin);

CustomEase.create("settle", "0.22, 1, 0.36, 1");
CustomEase.create("snap", "0.65, 0, 0.35, 1");
CustomEase.create("lift", "0.2, 0.9, 0.1, 1.15");

gsap.defaults({ duration: 0.32, ease: "settle" });

const mm = gsap.matchMedia();
mm.add("(prefers-reduced-motion: reduce)", () => {
  gsap.globalTimeline.timeScale(40);
  return () => gsap.globalTimeline.timeScale(1);
});

export { gsap, Flip, useGSAP, SplitText };
