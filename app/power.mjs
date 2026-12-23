// Who gets golden hair and an aura, as the settings window offers it.
const efforts = {
  top: ['max', 'ultra'],
  high: ['xhigh', 'max', 'ultra'],
};

export const powerChoices = [...Object.keys(efforts), 'none'];

/** Marks the people whose chat runs on the strongest model or a very high effort. */
export function withPower(employees, choice) {
  const strong = efforts[choice];
  return employees.map((employee) => ({
    ...employee,
    isPowered:
      strong !== undefined &&
      (/\bfable\b/i.test(employee.model ?? '') ||
        strong.includes(employee.effort)),
  }));
}
