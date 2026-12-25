import skillTagNames from '../../../../data/skill_tag_names.json' with { type: 'json' };

// キャラのチャットパレットの【ID 名前】（[ID 名前]・区切りの「:」「：」も可）から、そのスキルに付けた名前を返す。無ければ ''。
export function skillNameFromCommands(actor, skillId) {
    const sid = String(skillId || '').trim();
    if (!sid) return '';
    const regex = /[【\[]([^\s:：\]】]+)[\s:：]+([^】\]]+)[】\]]/g;
    for (const match of String(actor?.commands || '').matchAll(regex)) {
        const name = match[2].trim();
        if (match[1] === sid && name) return name;
    }
    return '';
}

export function skillTags(skill, rule) {
    const tags = Array.isArray(skill?.tags) ? skill.tags : [];
    const ruleTags = Array.isArray(rule?.tags) ? rule.tags : [];
    return [...tags, ...ruleTags];
}

export function isInstantSkillData(skill, rule) {
    return skillTags(skill, rule).includes(skillTagNames.automatic.INSTANT);
}

export function targetScopeFromSkillTags(skill, rule) {
    const tags = skillTags(skill, rule);
    if (tags.includes(skillTagNames.manual.SELF_TARGET)) return 'self';
    if (tags.includes(skillTagNames.manual.ALLY_TARGET)) return 'ally';
    return 'enemy';
}

/** 特記処理の中身。 */
export function extractRuleData(skill) {
    if (!skill || typeof skill !== 'object') return null;
    if (skill.rule_data && typeof skill.rule_data === 'object') return skill.rule_data;

    const ruleKeys = Object.keys(skill).filter((k) => {
        const key = String(k || '');
        const lower = key.toLowerCase();
        return lower.includes('rule')
            || lower.includes('special')
            || key.includes('特記処理');
    });
    for (const key of ruleKeys) {
        const raw = skill[key];
        if (!raw) continue;
        if (typeof raw === 'object') return raw;
        if (typeof raw === 'string' && raw.trim().startsWith('{')) {
            try {
                return JSON.parse(raw);
            } catch (_) {
                // no-op
            }
        }
    }

    // Fallback: parse any JSON-like field and pick one that looks like rule JSON.
    for (const key of Object.keys(skill)) {
        const raw = skill[key];
        if (typeof raw !== 'string') continue;
        const trimmed = raw.trim();
        if (!trimmed.startsWith('{')) continue;
        try {
            const parsed = JSON.parse(trimmed);
            if (
                parsed
                && typeof parsed === 'object'
                && (
                    Array.isArray(parsed.cost)
                    || Array.isArray(parsed.effects)
                    || Array.isArray(parsed.tags)
                    || typeof parsed.deals_damage === 'boolean'
                    || parsed.target_scope !== undefined
                    || parsed.target_team !== undefined
                )
            ) {
                return parsed;
            }
        } catch (_) {
            // no-op
        }
    }
    return null;
}

/** 技の対象：self・ally・enemy・any。 */
export function targetScopeOfSkill(skill) {
    if (!skill) return 'enemy';
    const rule = extractRuleData(skill) || {};
    const candidates = [
        skill.target_scope,
        skill.targetScope,
        skill.target_team,
        skill.targetTeam,
        rule.target_scope,
        rule.targetScope,
        rule.target_team,
        rule.targetTeam
    ];
    for (const raw of candidates) {
        const text = String(raw || '').trim().toLowerCase();
        if (!text) continue;
        if (['self', 'self_only', 'caster', '自分', '自分対象', '自身', '自己対象'].includes(text)) return 'self';
        if (['enemy', 'enemies', 'foe', 'opponent', 'opponents', '敵', '敵対', 'opposing_team', '相手陣営', '相手陣営対象', '相手陣営指定'].includes(text)) return 'enemy';
        if (['ally', 'allies', 'friend', 'friends', '味方', '味方対象', '味方指定', '同陣営', '同陣営対象', '同陣営指定', 'same_team'].includes(text)) return 'ally';
        if (['any', 'all', 'both', '全体', 'all_targets'].includes(text)) return 'any';
    }

    return targetScopeFromSkillTags(skill, rule);
}

const massTypes = new Map([
    ['mass_summation', 'mass_summation'], ['summation', 'mass_summation'],
    ['sum', 'mass_summation'], ['広域-合算', 'mass_summation'], ['合算', 'mass_summation'],
    ['mass_individual', 'mass_individual'], ['individual', 'mass_individual'],
    ['広域-個別', 'mass_individual'], ['個別', 'mass_individual'],
    [skillTagNames.manual.WIDE, 'mass_individual'],
]);

export function inferMassSkillType(skill, rule = {}) {
    for (const keys of [
        ['mass_type', 'target_type', 'targeting', 'targetType'],
        ['距離', '射程', 'distance', '分類', 'カテゴリ', 'category', '対象', 'target'],
    ]) {
        for (const source of [skill, rule]) {
            for (const key of keys) {
                const value = source?.[key];
                const type = typeof value === 'string' && massTypes.get(value.trim().toLowerCase());
                if (type) return type;
            }
        }
    }
    return skillTags(skill, rule).includes(skillTagNames.manual.WIDE) ? 'mass_individual' : null;
}

export function isWideSkillData(skill) {
    return inferMassSkillType(skill) !== null;
}

export function hasWideSkill(char) {
    if (!window.allSkillData || !char.commands) return false;
    const regex = /【(.*?)\s+(.*?)】/g;
    let match;
    while ((match = regex.exec(char.commands)) !== null) {
        const skillId = match[1];
        const skillData = window.allSkillData[skillId];
        if (skillData && isWideSkillData(skillData)) {
            return true;
        }
    }
    return false;
}

// Global Bridge
if (typeof window !== 'undefined') {
    window.inferMassSkillType = inferMassSkillType;
    window.isWideSkillData = isWideSkillData;
    window.hasWideSkill = hasWideSkill;
    window.skillNameFromCommands = skillNameFromCommands;
}
