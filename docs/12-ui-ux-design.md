# 12. UI / UX Design Spec

Minimal, app-like, light theme, shadcn/ui components, purposeful animation, only the text that helps.

> **Two hard requirements apply to everything below:** (1) the design must **not look AI-generated**, and (2) it must **not use built-in/default icon sets** (no Lucide, Heroicons, etc.). Sections 13 and 14 define both. Where an earlier section conflicts with them, **sections 13 and 14 win**.

## 1. Principles

| Principle | In practice |
|---|---|
| **Minimal** | One primary action per screen. No illustrations, gradients, banners, or decorative cards. |
| **App-like** | Full-height screens, a sticky bottom action bar, bottom sheets on mobile, step transitions that slide like native navigation. Not a "web form". |
| **Stock shadcn** | Use components as installed. Customize **only design tokens** (colors, radius, font) in `globals.css`. No per-component restyling or wrapper chrome. |
| **Light only** | Define `:root` tokens only; delete the `.dark` block; set `color-scheme: light`. |
| **Less text** | Titles of 1–3 words, no helper paragraphs, no marketing copy, errors in one short line. |
| **Motion with meaning** | Animation confirms an action, shows direction, or hides latency. Never decorative. |
| **Fast** | Skeletons instead of spinners; optimistic selection; prefetch next step's data. |
| **Human-made** | Deliberate typography, a specific palette, real copy, and craft details. No generic AI-template look (section 13). |
| **Custom icons, few of them** | Custom-drawn SVG icons only, and text labels wherever a word works (section 14). |

## 2. Design tokens (the only customization)

```css
/* globals.css: light only */
:root {
  color-scheme: light;
  --radius: 0.5rem;
  --background: oklch(0.985 0.004 85);    /* warm off-white (section 13.2) */
  --foreground: oklch(0.22 0.01 70);      /* warm ink, not pure black */
  --primary: oklch(0.42 0.07 160);        /* default accent; clinic may override */
  --primary-foreground: oklch(0.985 0.004 85);
  /* muted, border, input, ring: warm greys, hairline borders; see section 13.2 */
}
/* remove .dark { ... } */
```

- **One accent only.** Allow each clinic to override `--primary` with a single brand color (store in `clinics.brand_color`, inject as a CSS variable on the widget root). Everything else stays neutral. The default accent and the warm neutrals are defined in section 13.2, not the stock near-black/white.
- **Font:** do **not** default to Inter or Geist. Choose deliberately; see section 13.2.
- **Type scale:** title `text-lg font-semibold`, body `text-sm`, meta `text-xs text-muted-foreground`.
- **Spacing:** 4-pt grid, with `p-4` screen padding, `gap-3` between items, `gap-6` between groups.
- **Shadows/borders:** use shadcn defaults (hairline borders, no custom shadows). Prefer borders over shadows.
- **Tap targets:** at least 44 px high on mobile (`h-11` buttons and list rows).

## 3. shadcn components to install

```bash
npx shadcn@latest add button tabs card avatar badge input input-otp textarea \
  label select calendar popover drawer dialog sheet skeleton scroll-area separator \
  sonner progress form radio-group toggle-group tooltip alert
# Dashboard additionally:
npx shadcn@latest add sidebar table dropdown-menu command breadcrumb
```

| Need | Component |
|---|---|
| Mode switch (Slots / AI) | `Tabs` (segmented control look) |
| Service & doctor lists | `RadioGroup` rows or plain `Button variant="outline"` rows |
| Date picker (far dates) | `Calendar` inside `Popover` |
| Time chips | `ToggleGroup` (single) |
| Patient details | `Form`, `Input`, `Label` |
| Email code | `InputOTP` |
| Mobile container | `Drawer` (vaul) |
| Desktop container | fixed panel (or `Dialog`) |
| Loading | `Skeleton` |
| Feedback | `sonner` toast (errors, "slot taken") |
| Progress | thin `Progress` bar at the top (no step labels) |
| Chat | `ScrollArea` + `Input` + `Button` + `Avatar` (composed; shadcn has no core chat component). Vercel's *AI Elements* library is shadcn-based and optional; verify its current status before adopting. |
| Dashboard shell | `Sidebar`, `Table`, `Sheet` (appointment details), `Badge` (status), `DropdownMenu` |

## 4. Container & layout

| Viewport | Behavior |
|---|---|
| Mobile (< 640 px) | Opens as a full-height `Drawer` from the bottom (about 92 vh). Sticky bottom action bar with `pb-[env(safe-area-inset-bottom)]`. |
| Desktop | Floating launcher (bottom-right) opens a 400 × 640 px panel with `rounded-xl border`. |
| Embedded in iframe | Fills the iframe: same app layout, no outer chrome. |

Screen anatomy (always the same):

```
┌──────────────────────────┐
│ ←  Title            ✕    │  header (h-14): back, title, close
│▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔           │  progress (manual flow only)
│                          │
│        content           │  scrollable
│                          │
│                          │
├──────────────────────────┤
│  [      Continue      ]  │  sticky bar: ONE primary button
└──────────────────────────┘
```

## 5. Screens

### 5.1 Home (mode switch)

```
┌──────────────────────────┐
│  Book appointment     ✕  │
│  ┌──────────┬─────────┐  │
│  │  Slots   │   AI    │  │  Tabs
│  └──────────┴─────────┘  │
│                          │
│  (content of selected)   │
└──────────────────────────┘
```

- Tabs are the single mode switch. **Slots** is the default. Switching keeps any selections made (service, doctor) in shared state.
- The active tab indicator slides between tabs (shared `layoutId`).

### 5.2 Manual flow (Slots)

Four short screens. Back is always available.

| Step | Title | Content | Primary button |
|---|---|---|---|
| 1 | Service | List of services (name + duration in `text-muted-foreground`) | tap row = auto-advance (no button) |
| 2 | Doctor | "Any available" row first, then doctors (`Avatar`, name, specialty) | tap row = auto-advance |
| 3 | Time | Horizontal date strip (7 days, swipeable) + time chips; a text button ("More dates") opens `Calendar` in a `Popover` for later dates | Continue (disabled until a time is chosen) |
| 4 | Details | Name, phone, email → `InputOTP` appears inline after "Send code" | Confirm |

Then **Success** (see 5.4).

Design notes:
- **Auto-advance on tap** for steps 1 and 2 removes two buttons and two taps.
- Time chips show only the time (`5:30 PM`). The date is already selected above.
- Past/unavailable slots are **not shown** (never disabled-and-greyed clutter). If a day has no slots, show it dimmed in the date strip and skip to the next available date on tap.
- Show the clinic's time zone once, as `text-xs` under the chips, only if it differs from the viewer's.
- Summary chip row (service · doctor · time) stays pinned above the button on steps 3 and 4 so the patient always sees what they're booking.

### 5.3 AI flow (AI tab)

```
┌──────────────────────────┐
│  Book appointment     ✕  │
│  [ Slots | •AI ]         │
│                          │
│     How can I help?      │  empty state: one line
│  (Book) (Reschedule)     │  suggestion chips (3 max)
│  (Cancel)                │
│                          │
│ ┌──────────────────────┐ │
│ │ Message…          ↑  │ │  input bar
│ └──────────────────────┘ │
└──────────────────────────┘
```

In conversation:

```
            I need a dermatologist
            tomorrow evening          ← user bubble (primary)
Dr. Ayesha · Dermatology
(5:00 PM) (5:30 PM) (6:00 PM)        ← assistant text + slot chips
            5:30 PM                   ← tapping a chip sends it
┌──────────────────────────┐
│ Dr. Ayesha · Dermatology │          ← confirm card
│ Tue 1 Dec · 5:30 PM      │
│ [ Change ]  [ Confirm ]  │
└──────────────────────────┘
```

- **Chat bubbles:** user = `bg-primary text-primary-foreground`, assistant = `bg-muted`. No avatars or names on every message; assistant avatar only on the first message of a group.
- **Slot chips** are rendered from the tool result (the same `ToggleGroup`/`Button outline` style as the manual flow, so both modes feel identical).
- **Confirm card:** one `Card` with the three facts and two buttons. Tapping **Confirm** is the unambiguous consent the agent requires.
- **Verification:** if the patient isn't verified, an inline `InputOTP` card replaces the confirm card ("Enter code").
- **Footer micro-text (single line, `text-xs`):** "AI assistant · Not for emergencies". Always visible, never a banner.
- **Handoff:** a text button ("Call") in the header, always visible.
- **Streaming:** text streams in; typing indicator appears only before the first token.

### 5.4 Success

```
   Booked
   5:30 PM            ← the time, large (display typeface)
   Tue 1 Dec
   Dr. Ayesha

[ Add to calendar ]
[ Done ]
```

Two buttons max. "Manage" is in the email, not on this screen.

### 5.5 Manage page (`/manage/[token]`)

Same app layout: summary, then **Reschedule** (opens the time step) and **Cancel** (outline destructive). Cancel uses a `Drawer` confirm: "Cancel appointment?" → **Cancel appointment** / **Keep**.

### 5.6 Staff dashboard (kept equally minimal)

| Area | Design |
|---|---|
| Shell | shadcn `Sidebar`, **text labels only, no icons**: Today, Calendar, Patients, Doctors, Services, Settings |
| Today | Simple agenda list grouped by hour; row = time, patient, service, status `Badge` |
| Calendar | Day/week grid built with CSS grid; click a slot opens a `Sheet` to create or edit |
| Appointment details | `Sheet` from the right: summary, status actions, AI transcript link if `source = ai` |
| Tables | shadcn `Table`, filters as inline `Select`/`Input`, no card wrappers |
| Badges | confirmed (default), pending (secondary), cancelled (outline), no-show (destructive) |

## 6. Microcopy (the entire public vocabulary)

| Where | Text |
|---|---|
| Widget title | Book appointment |
| Tabs | Slots · AI |
| Steps | Service · Doctor · Time · Details |
| Doctor "any" row | Any available |
| Buttons | Continue · Confirm · Change · Done · Add to calendar · Cancel appointment · Keep |
| Fields | Name · Phone · Email · Code |
| AI empty state | How can I help? |
| AI suggestions | Book · Reschedule · Cancel |
| AI input placeholder | Message |
| AI footer | AI assistant · Not for emergencies |
| Success | Booked |
| No slots | No times · *Next: Tue 1 Dec* (button) |
| Slot taken (toast) | Just taken. Pick another. |
| Generic error (toast) | Something went wrong. Try again. |
| AI unavailable | AI is unavailable. Use Slots. (button: Slots) |

**Rules:** no sentences where a word works; no exclamation marks; no emoji; no placeholder text that repeats the label; no tooltips for obvious icons; validation errors are 2–4 words ("Enter a valid phone").

## 7. Motion spec

**Library:** `motion` (the Framer Motion successor) for orchestration, plus `tw-animate-css` (already used by shadcn) for simple enter/exit utilities. Wrap the widget in `<MotionConfig reducedMotion="user">` so animations are removed for users who prefer reduced motion.

**Rules:** animate only `transform` and `opacity`; durations 150–250 ms (sheets up to 350 ms); ease-out for entering, ease-in for exiting; max one primary animation at a time.

| Interaction | Animation | Timing |
|---|---|---|
| Open widget | Drawer slides up (vaul default) / desktop panel fades + scales from 0.96, anchored to the launcher | 250 ms spring |
| Step forward / back | Direction-aware slide: new screen enters from right (forward) or left (back) by 24 px with fade; old exits opposite | 220 ms, `AnimatePresence` |
| Tab switch | Active indicator slides (`layoutId`), content cross-fades | 200 ms |
| List rows appear | Stagger fade-up (8 px), 30 ms between items, capped at 8 items | 200 ms each |
| Row / chip select | Scale 0.97 on press → 1; selected state is a background/border color change (no check icon) | 120 ms |
| Date strip | Selected pill moves with shared `layoutId` | 200 ms |
| Time chips load | Skeletons → chips fade in with 20 ms stagger | 200 ms |
| Primary button | Press scale 0.98; loading state swaps label for spinner without changing width | 100 ms |
| Progress bar | Width animates between steps | 250 ms |
| Chat message | Fade + translate-y 8 px → 0 | 180 ms |
| Typing indicator | Three dots, opacity pulse, offset 120 ms | 900 ms loop |
| Confirm card | Scales from 0.98 and fades in | 200 ms |
| Success | "Booked" fades in, then the time/date/doctor lines fade up in sequence (no checkmark, no confetti) | 200 ms + 3 × 60 ms stagger |
| Slot taken | Chip shakes (x: ±4 px, 2 cycles), toast appears, slots refetch with fade | 300 ms |
| Toast | `sonner` defaults | n/a |
| Dashboard sheet | `Sheet` defaults | n/a |

### Reference snippets

```tsx
// Direction-aware step transition
const variants = {
  enter: (dir: number) => ({ x: dir * 24, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir * -24, opacity: 0 }),
};

<AnimatePresence mode="wait" custom={dir} initial={false}>
  <motion.div
    key={step}
    custom={dir}
    variants={variants}
    initial="enter" animate="center" exit="exit"
    transition={{ duration: 0.22, ease: "easeOut" }}
    className="flex-1 overflow-y-auto p-4"
  >
    {screen}
  </motion.div>
</AnimatePresence>
```

```tsx
// Staggered list
const list = { show: { transition: { staggerChildren: 0.03 } } };
const item = { hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } };

<motion.ul variants={list} initial="hidden" animate="show">
  {items.slice(0, 8).map(i => <motion.li key={i.id} variants={item}>…</motion.li>)}
</motion.ul>
```

```tsx
// Success: plain text reveal (no icon)
const lines = { show: { transition: { staggerChildren: 0.06, delayChildren: 0.2 } } };
const line = { hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0, transition: { duration: 0.2, ease: "easeOut" } } };

<motion.div variants={lines} initial="hidden" animate="show">
  <motion.p variants={line} className="text-sm text-muted-foreground">Booked</motion.p>
  <motion.p variants={line} className="font-display text-5xl tabular-nums">5:30 PM</motion.p>
  <motion.p variants={line}>Tue 1 Dec · Dr. Ayesha</motion.p>
</motion.div>
```

## 8. States

| State | Treatment |
|---|---|
| Loading slots | `Skeleton` chips (same size as real chips, so there's no layout shift) |
| Empty day | "No times" + button to next available date |
| Slot taken | Shake + toast, auto-refresh, keep the user on the Time step |
| Network error | Inline `Alert` with one retry button |
| OTP wrong | Input shakes; error text "Wrong code" |
| AI error | Message bubble with "Try again" ghost button; after two failures, offer **Slots** |
| Disabled primary | `disabled` (stock style). Never hide the button. |

## 9. Accessibility

- Keep shadcn's default focus rings; ensure every interactive element is keyboard reachable in logical order.
- Focus moves to the new screen's title on step change; Escape closes; focus returns to the launcher.
- Chat log: `role="log" aria-live="polite"`; slot chips are real buttons with full labels (`aria-label="Tuesday 1 December, 5:30 PM"`).
- Contrast: use shadcn's neutral tokens (meets AA); don't use `text-muted-foreground` for essential info.
- Respect `prefers-reduced-motion` (see section 7).
- Support text zoom to 200 % without horizontal scroll.
- Forms: labels always present (visually concise), errors announced via `aria-describedby`.

## 10. Implementation rules (to keep it clean)

1. **No custom component styling.** If it can't be done with shadcn props/variants or tokens, reconsider the design.
2. **No extra wrappers for decoration** (no gradient headers, hero cards, icon circles, section dividers beyond `Separator` where truly needed).
3. **Custom icons only** (section 14). `lucide-react` and other icon packages are banned, enforced by lint.
4. **No images** except doctor `Avatar` (initials fallback if no photo).
5. **Global state for the widget** in one small store (Zustand or `useReducer`): `{ mode, step, dir, serviceId, doctorId, startsAt, patient }`. Both modes read and write it, which is how switching modes keeps context.
6. **Prefetch** the next step's data on selection (availability for the selected doctor and next 7 days).
7. **Storybook or a `/dev/widget` page** showing every state (loading, empty, error, success) for quick review.

## 11. Component map

```
src/components/widget/
├─ Widget.tsx            # Drawer/panel shell + MotionConfig + store provider
├─ Header.tsx            # back · title · close (+ handoff icon in AI)
├─ ModeTabs.tsx          # Tabs: Slots | AI
├─ StepStage.tsx         # AnimatePresence step transitions
├─ manual/
│  ├─ ServiceStep.tsx
│  ├─ DoctorStep.tsx
│  ├─ TimeStep.tsx       # DateStrip + TimeChips + Calendar popover
│  └─ DetailsStep.tsx    # Form + InputOTP
├─ ai/
│  ├─ ChatPanel.tsx      # ScrollArea + messages + input
│  ├─ Message.tsx
│  ├─ SlotChips.tsx      # shared with TimeChips
│  ├─ ConfirmCard.tsx
│  └─ OtpCard.tsx
├─ SuccessScreen.tsx
└─ StickyBar.tsx         # safe-area-aware primary action

src/components/icons/    # custom-drawn SVG set (section 14)
└─ index.tsx             # Close, Back, Chevron, Check, Calendar, Send, Phone
```

## 12. Review checklist

- [ ] Every screen has one primary action and ≤ 1 line of secondary text
- [ ] No component has custom CSS beyond Tailwind utilities for layout
- [ ] Light theme only; no `dark:` classes anywhere
- [ ] All copy is from the microcopy table (or equally short)
- [ ] Each animation is in the motion table and respects reduced motion
- [ ] 360 px wide viewport has no horizontal scroll; tap targets ≥ 44 px
- [ ] Manual and AI modes produce visually identical slot chips and confirmation
- [ ] Passes the slop audit (section 13.5)
- [ ] Zero imports from `lucide-react` or any icon package, including inside `components/ui/*` and the toast component

---

## 13. Anti-AI-slop design rules

"AI slop" is the generic look produced by default templates and model-generated UI. Users and designers recognize it instantly. The goal is a product that looks **designed by a person with opinions**.

### 13.1 How this fits with "stock shadcn"

shadcn gives us **structure and behavior** (accessible dialogs, tabs, calendar logic). It must not give us the **look**. The character comes from:

1. tokens (type, color, radius, spacing),
2. a deliberate typeface,
3. custom icons (section 14),
4. specific, human copy,
5. composition (alignment, density, rhythm).

Because shadcn copies component source into our repo, we **own** these files. It is allowed to edit `components/ui/*` to swap icons and tune radius or spacing. It is still **not** allowed to add decorative wrappers, gradients, or shadows.

### 13.2 Identity (decide once, then stick to it)

| Element | Default look to avoid | Direction to use |
|---|---|---|
| **Typeface** | Inter or Geist everywhere | A humanist sans with character for UI (e.g. *Instrument Sans*, *Figtree*, *Schibsted Grotesk*) and, optionally, a serif or display face for titles and the big time on the success screen (e.g. *Newsreader*, *Fraunces*). Max two families. Check the license (prefer OFL fonts from Google Fonts or a purchased font). |
| **Numerals** | Proportional digits that jitter | `font-variant-numeric: tabular-nums` on all times and dates, so times line up in columns. |
| **Palette** | White + blue/purple gradient; near-black default | Warm off-white background (e.g. `oklch(0.985 0.004 85)`), warm ink text (not pure black), hairline warm-grey borders, **one** muted accent (starting suggestion: deep green `oklch(0.42 0.07 160)`; each clinic can override). No gradients anywhere. |
| **Shape** | `rounded-2xl` on everything, pill buttons, soft shadows | One consistent radius (start at `0.5rem`), square-ish chips, hairline borders, **no shadows** except what overlays (drawer, popover) need. |
| **Layout** | Everything centered, cards inside cards, equal padding everywhere | Left-aligned text, a clear baseline grid, tighter spacing inside groups and larger spacing between groups, lists as plain rows divided by hairlines instead of a card per item. |
| **Hierarchy** | Everything medium weight | Strong contrast between sizes and weights: a big time or title, small quiet metadata. |

Set these once in `globals.css` and `next/font`; do not scatter overrides.

### 13.3 Known AI-template tells and what to do instead

| Tell | Instead |
|---|---|
| Purple/blue gradients, glow, glassmorphism, blurred blobs | Flat color; hairlines |
| Sparkle ✨ / magic-wand icon or gradient badge for "AI" | Plain text label "AI" or "Assistant". The AI is a tool, not a feature to advertise. |
| Emoji in UI or copy | None |
| Icon inside a tinted circle above every heading | No icons in headings |
| Centered hero card with icon, title, subtitle, button | Left-aligned content that starts at the top |
| Cards with the same radius, shadow, and padding repeated | Rows divided by hairlines; a card only for the one thing that needs emphasis (confirm card) |
| Bouncy/overshoot springs, shimmer on everything, everything fades in | Short ease-out motion, only where the motion table says so |
| Animated checkmark in a green circle, confetti | Plain text reveal (see success screen) |
| Generic copy: "Seamless", "Effortlessly", "Let's get you booked!", "Oops!" | Short, factual, specific words from the microcopy table |
| Stock avatars, lorem-ipsum-like placeholder names ("John Doe") | Real clinic data in all mockups and demos; initials fallback only |
| Perfectly symmetric, evenly spaced "feature" grids | Not applicable in this product; do not add them |
| Default shadcn zinc/neutral palette untouched | Our palette (13.2) |
| Uniform 16 px type everywhere | Deliberate scale and weight contrast |
| Over-explaining with helper text and tooltips | Delete the text |

### 13.4 Voice for the AI assistant
- No persona, no name like "Aria", no "I'm so excited to help!". One or two short sentences per turn.
- Plain, concrete wording: "Dr. Ayesha has 5:00, 5:30 and 6:00 PM tomorrow." Not "Great news! I found some wonderful options for you!".
- No emoji, no exclamation marks, no filler apologies. Add this to the system prompt (rule 10 in [06](06-ai-chat-agent.md)): *"Write like a calm receptionist: brief, plain, no emoji, no exclamation marks, no filler."*

### 13.5 Slop audit (run before every release)
- [ ] **Squint test:** blur the screenshot. Is there one clear focal point per screen?
- [ ] **Grayscale test:** does it still read clearly without color?
- [ ] **Remove-one-thing test:** for every element, delete it; if nothing is lost, delete it for real.
- [ ] **Default test:** could this screen be mistaken for an unmodified shadcn/Tailwind template? If yes, the identity tokens aren't doing enough.
- [ ] **Reference test:** compare it against three reference products or print designs the team chose on purpose, not AI-generated mockups.
- [ ] **Real-content test:** long doctor names, long service names, 20 services, an empty day, Urdu or right-to-left text if clinics need it. The layout must hold.
- [ ] **Copy test:** read every string aloud. Cut anything a receptionist wouldn't say.
- [ ] **Human review:** a designer (or at least someone with design taste who didn't build it) signs off on screenshots. A checklist reduces slop but doesn't replace taste.

> Note: no rule set can guarantee a design "doesn't look AI-made". These rules remove the common tells, but the result depends on making real choices (typeface, palette, spacing) and having a person review them.

---

## 14. Icons: custom only

**Requirement:** no built-in or off-the-shelf icon sets. That means no `lucide-react` (shadcn's default), Heroicons, Phosphor, Radix Icons, etc.

### 14.1 Strategy

1. **Use words, not icons, wherever possible.** Buttons, tabs, and nav items are text. This is also better UX and matches the "minimal text" rule: a clear word beats an ambiguous glyph.
2. **Draw a tiny custom set** for the few places an icon is truly needed.
3. **Never trace or lightly modify** an existing set. It carries the same look and may carry license obligations.

### 14.2 The complete set for the widget

| Icon | Used for | Could it be text instead? |
|---|---|---|
| Close | Drawer/panel close | Keep icon (universal) |
| Back | Step back | Keep icon, with `aria-label="Back"` |
| Chevron | Select/accordion/date-strip arrows | Keep |
| Check | Selected option in lists/selects | Optional: use a filled background instead |
| Calendar | Only inside the `Calendar` header if needed | Prefer text ("More dates") |
| Send | Chat send button | Could be the text "Send" |
| Phone | Handoff | Use text "Call" instead |

Target: **about 6 to 8 icons total** for the widget. The dashboard uses text labels and adds icons only where a label is impossible.

### 14.3 Drawing spec (give this to the designer, or draw it ourselves)

| Property | Value |
|---|---|
| Grid | 20 × 20 viewBox, 2 px padding (live area 16 × 16) |
| Stroke | 1.5 px, `currentColor`, no fills |
| Terminals and joins | Pick **one** style and apply it to all icons. Suggestion: butt/square caps with miter joins for a more editorial, less "friendly app" look than the usual rounded caps. |
| Geometry | Built from straight lines and simple arcs; same optical weight across the set |
| Delivery | One React component per icon, inline SVG, no external files or font icons |

```tsx
// src/components/icons/index.tsx
import type { SVGProps } from "react";

const base: SVGProps<SVGSVGElement> = {
  viewBox: "0 0 20 20", width: 20, height: 20, fill: "none",
  stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "square",
  strokeLinejoin: "miter", "aria-hidden": true,
};

export const CloseIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M5 5l10 10M15 5L5 15" /></svg>
);
export const BackIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M12.5 4.5L7 10l5.5 5.5" /></svg>
);
export const ChevronIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M5 8l5 5 5-5" /></svg>
);
export const CheckIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M4.5 10.5l4 4 7-8" /></svg>
);
```

(These paths are placeholders to show the pattern. Final glyphs should be drawn and refined in a vector tool so the set feels cohesive.)

Icon-only buttons must have an accessible name: `<Button aria-label="Close">`. Never rely on the glyph alone.

### 14.4 Removing the icons hidden inside shadcn

shadcn components import Lucide internally. They must all be replaced:

| Component | Hidden icon |
|---|---|
| `Dialog`, `Sheet`, `Drawer` | Close "X" |
| `Select`, `DropdownMenu`, `Accordion`, `Breadcrumb` | Chevrons, check marks |
| `Calendar` | Previous/next chevrons |
| `Checkbox`, `RadioGroup` | Check mark, dot (use CSS shapes) |
| `InputOTP` | Separator (use a plain dash or gap) |
| `Sonner` (toasts) | Success/error/info icons: pass custom `icons` or disable them (verify the option in the current Sonner docs) |
| `Sidebar` | Trigger icon (replace with a text "Menu" button) |

Steps:
1. Run `grep -r "lucide-react" src/` after every `shadcn add`. New components bring the import back.
2. Replace each import with our components from `@/components/icons` (or remove the icon).
3. Enforce with ESLint:

```js
// eslint.config.js (excerpt)
{
  rules: {
    "no-restricted-imports": ["error", {
      paths: [{ name: "lucide-react", message: "Use custom icons from @/components/icons." }],
      patterns: ["@heroicons/*", "react-icons/*", "@phosphor-icons/*", "@radix-ui/react-icons"]
    }]
  }
}
```

4. Remove `lucide-react` from `package.json`. If a build fails on a missing import, you've found a stray icon.

### 14.5 Other "built-in" visuals to avoid
- No icon fonts, emoji, or stock illustration packs.
- No default shadcn demo imagery or avatars from placeholder services.
- Favicon and launcher mark: a simple typographic mark (the clinic's initial or name in the display typeface), not a generic stethoscope/heart/cross icon.
