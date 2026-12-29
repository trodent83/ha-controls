# Radiator Control Card (`custom:radiator-control-card`)

Unified **Luminous Studio Slate** controller for mutually exclusive washroom/drying-room heating and dehumidifying (`None` / `Heating` / `Dehumidify`), with zero `backdrop-filter` blur.

## Configuration Options

| Key | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `climate_entity` | `string` | Yes | Oil radiator `climate.*` entity. |
| `name` | `string` | No | Card title (default: `Radiator`). |
| `sensor_entity` | `string` | No | Room temperature `sensor.*` used for threshold badge coloring. |
| `select_entity` | `string` | No | Mode state machine `input_select.*` (`None`, `Heating`, `Dehumidify`). |
| `timer_entity` | `string` | No | Safety countdown `timer.*` (tap to pause, hold mode button for `timer_hold_action`). |
| `timer_hold_action` | `object` | No | Standard Lovelace action executed on hold of `Heating` or `Dehumidify`. |
| `door_sensor_entity` | `string` | No | Interlock `binary_sensor.*` displaying a red **Door Open** badge when `'on'`. |
| `dehumidifier_entity` | `string` | No | Dehumidifier `switch.*` (default: `switch.dehumidifier_power_control`). |
| `dehumidifier_run_time_entity` | `string` | No | Cumulative runtime `input_number.*` in hours (default: `input_number.dehumidifier_run_time`). |
| `dehumidifier_threshold_entity` | `string` | No | Tank-empty threshold `input_number.*` in hours (default: `input_number.dehumidifier_cleaning_threshold`). |
| `heat_level_entity` | `string` | No | Optional `select.*` / `input_select.*` rendered as compact 1/2/3 flame-icon buttons. |
| `child_lock_entity` | `string` | No | Optional `switch.*` rendered as a padlock toggle button (`switch.toggle`). |
| `power_entity` | `string` | No | Optional `sensor.*` showing live wattage (`W`) pill inside `Dehumidify` mode. |
| `tank_full_entity` | `string` | No | Optional `input_boolean.*` / `binary_sensor.*` displaying an amber **Tank Full** header warning when `'on'`. |
| `temperature_thresholds` | `array` | No | Threshold rules `[{ value: 22.5, color: "red" }, ...]`. |
| `heating_animation` | `string` | No | Active Heating icon animation (default: `pulse`). |
| `dehumidifier_animation` | `string` | No | Active Dehumidify icon animation (default: `rotating`). |

## Example YAML

```yaml
type: custom:radiator-control-card
name: Drying Climate
climate_entity: climate.kesser_oil_radiator
sensor_entity: sensor.sonoff_snzb_02d_temperature
select_entity: input_select.washroom_control
timer_entity: timer.kesser_oil_radiator_timer
door_sensor_entity: binary_sensor.washroom_side_door_sensor
dehumidifier_entity: switch.dehumidifier_power_control
dehumidifier_run_time_entity: input_number.dehumidifier_run_time
dehumidifier_threshold_entity: input_number.dehumidifier_cleaning_threshold
heat_level_entity: select.kesser_oil_radiator_temperature_level
child_lock_entity: switch.kesser_oil_radiator_child_lock
power_entity: sensor.dehumidifier_power_control_power
tank_full_entity: input_boolean.dehumidifier_tank_full
timer_hold_action:
  action: perform-action
  perform_action: script.radiator_cap_timer
temperature_thresholds:
  - value: 22.5
    color: red
  - value: 18.0
    color: green
  - value: 0.0
    color: yellow
```
