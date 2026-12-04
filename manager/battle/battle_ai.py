import random

from manager.battle.skill_access import list_usable_skill_ids
from manager.logs import setup_logger

logger = setup_logger(__name__)


def ai_suggest_skill(char):
    if not char:
        return None
    usable_skills = list_usable_skill_ids(char, allow_instant=False)
    if not usable_skills:
        return None
    suggested = random.choice(usable_skills)
    logger.info("[AI] Suggested skill %s for %s (pool=%d)", suggested, char.get("name", "Unknown"), len(usable_skills))
    return suggested
