---
trigger: always_on
---

Guidelines in CONTRIBUTING.md must be followed.
README.md and the corresponding documentation page in the docs/ directory must be updated for all added features or settings.
CHANGELOG.md must always be updated to document the changes under the correct version header.
Avoid deprecated/unsupported Home Assistant UI controls. Specifically:
- Do NOT use `<ha-textfield>` (use `<ha-input>` instead).
- Do NOT use `<mwc-list-item>` or `<ha-list-item>` inside `<ha-select>` (pass `.options=${[{ value, label }, ...]}` directly to `<ha-select>` and handle `@selected` instead).
- Do NOT use `<ha-formfield>` (place the label directly inside `<ha-switch>`'s default slot instead).
- Do NOT use legacy `<ha-button raised>` or `<ha-button outlined>` (use Web Awesome `<ha-button appearance="filled|outlined" variant="brand|neutral|danger|warning|success">`).
Always follow SemVer / .NET style versioning (`Major.Minor.Patch/Bug`) for version increments: Major is for breaking changes, Minor is for new features, and Patch/Bug is for bug fixes (e.g. 1.3.9 to 1.3.10, not 1.4.0).
If you add any feature, settings option, or custom layout functionality to a card/control, you MUST also add corresponding adjustments (inputs, dropdowns, switches, etc.) inside the visual configuration card editor GUI so that users do not have to rely on raw YAML mode.