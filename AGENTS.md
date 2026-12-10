# Project Instructions

This is a personal calorie-tracking desktop app for Windows. The app runs offline and stores its data on the same machine.

# Frontend Design Rules

Use these design rules every time you build UI:

- Rounded corners inside rounded corners: inner radius = outer radius minus the padding
- Borders: swap solid hex for alpha colours ex: rgb(0 0 0 / 0.12) so they blend into whatever’s behind them
- Colour palettes: use OKLCH, not HSL, so the same lightness value actually looks the same
- Gradients: write “in oklch” ex: linear-gradient(90deg in oklch, blue, orange) so the middle doesn’t turn grey
- Icons: their stroke width should match the weight of the label beside them
- Carousels: fade both edges w/ mask: linear-gradient(90deg, transparent, black 15% 85%, transparent)
- Swapping icons: blur the old one while it fades (filter: blur(4px))
- Dark mode: lighter surfaces = more depth, since shadows are basically invisible
- Product photos on white: mix-blend-mode: multiply and the white background disappears
