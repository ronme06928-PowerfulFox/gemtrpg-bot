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
