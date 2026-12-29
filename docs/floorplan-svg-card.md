# Floorplan SVG Card (`custom:floorplan-svg-card`)

GPU-fast dark-slate architectural SVG floorplan card (`12.235 m × 10.235 m`, English, no Garage) supporting three modes with zero `backdrop-filter` blur:

- **`mode: robot`** — Interactive tap-a-room selector writing a JSON segment array to `output_entity`, with numbered sequence badges, `Select All / Clear` (`show_toggle: true`), active room highlight (`currently_cleaning_entity`), read-only lock (`readonly_entity`), dock pad indicator (`EG` in `Office`, `OG1` above `Office`), and `vacuum_only: true` support for the future `UG` basement robot.
- **`mode: safety`** — Layer-filtered (`All | Safety | Open | Info`) corner-anchored safety dot overlay expanding to pulsing beacons on alarm/open/selected, plus `OG2` 4-roof-window Rain Guard driven by `weather_entity`.
- **`mode: climate`** — Per-room temperature and target setpoint overlay ready for future `20×` ViCare room thermostats.

## Example YAML

```yaml
type: custom:floorplan-svg-card
mode: robot
floor: EG
output_entity: input_text.eg_rooms_to_clean
currently_cleaning_entity: input_number.eg_currently_cleaned
readonly_entity: binary_sensor.eg_cleaning_robot_eg_robot_cleaning
show_toggle: true
room_map:
  living: 1
  dining: 2
  office: 3
  bedroom: 4
  hall: 5
  kitchen: 6
  bath: 7
  toilet: 8
```
