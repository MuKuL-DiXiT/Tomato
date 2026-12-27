# Design rules

## Feel

Premium, minimal, warm and calm. Food photos supply most of the color.
Laptop first (1440px, must work at 1366x768), then tablet and phone.

## Color tokens

background #161412
surface #24201D
raised #332D28
text #F3EDE2
muted text #BDB5A8
accent #D9855F (primary buttons, highlights; dark text on it)
cream #EDE6D8 (secondary highlight; dark text on it)
success, warning, danger: muted shades with readable contrast.
Define these once as variables or theme tokens. No raw hex in pages.

## Type

Headings: Space Grotesk 500. Body: Inter 400 and 500.
Hero 48-88px, page title 32-48px, card title 20-24px, body 16px.
No all-caps headlines and no extra-heavy weights.

## Shape and space

8px spacing scale. Pill buttons. Card radius 28px, inputs 16px.
Controls at least 44px high.

## Motion

150-250ms hover and panel transitions. Respect prefers-reduced-motion.
Decorative motion only on the customer home hero and ticker.

## Every data view needs

Loading (skeleton), empty, error with retry, and success states.

## Accessibility

Real buttons, links and labels. Visible focus. Keyboard operable.
Status is never shown by color alone.

## Money

Show prices in rupees, using the app's existing values.

## Two densities

Customer pages: spacious and visual.
Restaurant, rider and admin pages: compact, scannable, little decoration.
