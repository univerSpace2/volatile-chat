const FIRST_STAGE_END_SECONDS = 20;
const SECOND_STAGE_END_SECONDS = 55;
const TTL_SECONDS = 60;

export function getOpacity(ageMs: number): number {
  const ageSec = Math.max(0, ageMs / 1000);
  if (ageSec >= TTL_SECONDS) {
    return 0;
  }

  if (ageSec <= FIRST_STAGE_END_SECONDS) {
    return 1 - 0.2 * (ageSec / FIRST_STAGE_END_SECONDS);
  }

  if (ageSec <= SECOND_STAGE_END_SECONDS) {
    return 0.8 - 0.25 * ((ageSec - FIRST_STAGE_END_SECONDS) / (SECOND_STAGE_END_SECONDS - FIRST_STAGE_END_SECONDS));
  }

  return 0.55 * (1 - (ageSec - SECOND_STAGE_END_SECONDS) / (TTL_SECONDS - SECOND_STAGE_END_SECONDS));
}
