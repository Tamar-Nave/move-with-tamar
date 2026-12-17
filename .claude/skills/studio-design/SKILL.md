---
name: studio-design
description: The Move with Tamar signature visual design (the owner approved it as "our design") - the ceramic kettlebell that fills with terracotta, the champagne-gold medal with the studio symbol, colours, emboss, motion rules. Use when designing or changing any progress, achievement, badge or reward visual in this app, or any new hero element, mockup or marketing piece that should look like it belongs to the studio.
---

# Move with Tamar: signature design

Approved by the owner on 16.12.2026. Code is the source of truth: `src/components/kettlebell.tsx`, `src/components/medal-art.tsx`, `src/components/medal-popup.tsx`, `src/lib/theme.ts`, `src/components/monogram.tsx`. The approved interactive mockup is `docs/goal-kettlebell.html` (local only, not in git).

## The language
- **One physical object per idea**, rendered like a real thing with weight: matte ceramic kettlebell = progress; brushed champagne-gold medal on a terracotta ribbon = achievement. Never emoji, clip-art, flat icons or confetti.
- **The studio symbol is part of the object.** Always the `Monogram` vector (never the logo with "TAMAR NAVE / Fitness & Beyond"), original proportions, embossed: a dark copy offset down-right, a light copy offset up-left, the face colour on top. Never a flat sticker.
- **Light comes from the top left.** Radial gradient base (light spot at about 36% 46%), soft edge darkening, one broad highlight, a thin highlight stroke on curved parts, a soft floor shadow.
- **Calm and grown-up.** Cream ground, white-glass cards as in `GLASS.card`, lots of air. The object is the only rich thing on the screen.

## Colours
| Use | Values |
| --- | --- |
| Cream ceramic | `#FFFDF7` → `#F0EEE4` → `#CDBFA6` |
| Terracotta fill | `#C98063` → `#A0573A` → `#663019` |
| Champagne gold | `#FFF3D2` → `#E9CD93` → `#C59A55` → `#F1DBA6` → `#A87C3C` |
| Ribbon | terracotta silk, `#B55D3D` family |
| Not earned yet | the same object, greyscale and faint (`grayscale(1) brightness(1.1)`, opacity .32) |

## Motion
- Liquid rises 1.4 s `cubic-bezier(.22,1,.36,1)`, with a gently curved surface; no stripes or segments. At 100% the surface line disappears, the whole object is filled, the symbol turns gold and one light sweep passes (1.3 s).
- Achievement: backdrop dims, medal turns in (rotateY), one shine across the metal, then the words.
- Animate only when something changed since she last looked. `prefers-reduced-motion`: no travel, no sweep, a simple fade.

## What did not work (do not repeat)
Hand-drawn flowers and plants, dark backgrounds, confetti and particles, "cute" shapes, generic medal icons, big permanent cards for a once-a-month event. Geometric objects drawn in SVG with gradients worked; organic shapes did not.

## Process
Mockup in the app's own look first (CLAUDE.md), her approval, then code. Put the symbol and the real numbers in the mockup.
