(function () {
  const {mark:dieMark, HIT_TIMINGS} = window.CatalogSkillDice;
  const dieNumber = text => text.charCodeAt(0) - 0x245f;
  const validDie = die => Number.isInteger(die) && die >= 1 && die <= 20;
  // 補正なしの定型文は読み取りの前に除く。
  function createReader(references = {}) {
    const REF = references;
    const LINK_REF_CACHE = {
      glossaryById: new Map((REF.glossary_refs || []).map(row=>[row.id || row.term_id, row.display_name || row.name || row.id])),
      skillById: new Map((REF.skill_refs || []).map(row=>[row.id,row.name || row.id])),
    };
    const NL_TIMING_MAP = [
      { key: "ラウンド終了時", timing: "END_ROUND" },
      { key: "マッチ終了時", timing: "END_MATCH" },
      { key: "使用時", timing: "PRE_MATCH" },
      { key: "的中時", timing: "HIT" },
      { key: "勝利時", timing: "WIN" },
      { key: "敗北時", timing: "LOSE" }
    ];
    const NL_FORBIDDEN_TIMING_WORDS = ["中時", "命中時"];
    const NL_TIMING_ALIASES = [
      { key: "マッチ勝利時", timing: "WIN" },
      { key: "マッチ敗北時", timing: "LOSE" },
      { key: "牽制成功時", timing: "CURB_SUCCESS" },
      { key: "破壊されずに的中時", timing: "HIT_UNBROKEN" },
      { key: "戦闘開始時", timing: "RESOLVE_START" },
      { key: "解決フェーズ開始時", timing: "RESOLVE_START" },
      { key: "即時発動", timing: "PRE_MATCH" },
      { key: "一方攻撃時", timing: "UNOPPOSED" }
    ];

    function _resolveLinkRefLabel(rawRef, explicitLabel){
      const label=String(explicitLabel||"").trim();
      if(label) return label;
      const ref=String(rawRef||"").trim();
      if(!ref) return "";
      const skillMatch=ref.match(/^skill\s*:\s*(.+)$/i);
      if(skillMatch){
        const sid=String(skillMatch[1]||"").trim();
        return LINK_REF_CACHE.skillById.get(sid) || sid;
      }
      return LINK_REF_CACHE.glossaryById.get(ref) || ref;
    }
    function _normalizeGlossaryMarkup(raw){
      let s=String(raw??"");
      const resolveInner=(inner)=>{
        const body=String(inner||"").trim();
        if(!body) return "";
        const sep=body.search(/[|｜]/);
        if(sep>=0){
          return _resolveLinkRefLabel(body.slice(0,sep), body.slice(sep+1));
        }
        return _resolveLinkRefLabel(body, "");
      };
      s=s.replace(/\[\[([^[\]]+?)\]\]/g,(_m,inner)=>resolveInner(inner));
      s=s.replace(/\[([^[\]]+?)\]/g,(_m,inner)=>resolveInner(inner));
      return s;
    }

    function _nlNormalizeWideChars(s){
      return String(s||"")
        .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xFEE0))
        .replace(/＋/g, "+")
        .replace(/－/g, "-");
    }
    function _nlContainsForbiddenTimingWord(raw){
      const s=String(raw||"").replace(/的中時/g,"");
      return NL_FORBIDDEN_TIMING_WORDS.find((w)=>s.includes(w)) || "";
    }
    function _nlCleanLine(raw){
      let s=_nlNormalizeWideChars(_normalizeGlossaryMarkup(String(raw||"").trim()));
      s=s.replace(/[【】]/g,"").replace(/（/g,"(").replace(/）/g,")");
      s=s.replace(/\s+/g," ");
      return s.trim();
    }
    function _nlSplitLines(rawText){
      const text=String(rawText||"").replace(/\r\n/g,"\n");
      if(!text.trim()) return { lines: [], errors: [] };
      const errors=[];
      if(text.includes("／")){
        errors.push("区切り記号は `。` と改行のみ使用できます（`／`は不可）。");
      }
      const lines=text
        .split(/[。\n]/)
        .map(_nlCleanLine)
        .filter(Boolean);
      return { lines, errors };
    }
    function _nlExtractTiming(sentence){
      const ng=_nlContainsForbiddenTimingWord(sentence);
      if(ng) return { error: '禁止語彙 ' + "'" + ng + "' を検出しました。'的中時' を使用してください。" };
      const src=String(sentence||"").trim();
      const start=src.replace(/^\(+\s*/,"").replace(/^[①-⑳]\s*/,"");
      const hit=[...NL_TIMING_ALIASES, ...NL_TIMING_MAP].find(row=>start.startsWith(row.key));
      if(!hit) return {};
      const body=_nlCleanLine(src.slice(src.indexOf(hit.key)+hit.key.length).replace(/^[\]\)\s:：-]+/,""));
      if(!body) return { error: "timing '" + hit.key + "' の後に効果本文がありません" };
      const mark=src.match(/^\(+\s*([①-⑳])/);
      if(mark && !HIT_TIMINGS.includes(hit.timing)) return { error: "打の番号は的中時・破壊されずに的中時だけに付けられます" };
      return mark ? { timing: hit.timing, body, die: dieNumber(mark[1]) } : { timing: hit.timing, body };
    }

    // 1文を読み、見出しの打の番号と、文末の「(N回まで)」を効果に付ける。
    function _nlParseTimed(line, errors, columnName, timing="HIT", die){
      const limit=line.match(/\((\d+)回まで\)$/);
      const parsed=_nlParseTriggerLine(limit ? line.slice(0,limit.index).trim() : line, errors, columnName, timing);
      if(!parsed) return [];
      if(limit && !HIT_TIMINGS.includes(timing)){
        _nlPushError(errors,columnName,line,"「(N回まで)」は的中時・破壊されずに的中時だけに付けられます。");
        return [];
      }
      for(const effect of parsed){
        if(die) effect.die=die;
        if(limit) effect.limit=Number(limit[1]);
        if(effect.type==="REUSE_DIE" && !(effect.die && effect.limit)) _nlPushError(errors,columnName,line,"ダイスの再使用は「(②的中時):このダイスを再使用(2回まで)」の形で書いてください。");
      }
      return parsed;
    }

    function _nlComparison(word){
      if(word==="以下") return "LTE";
      if(/より(?:高い|大きい)/.test(word)) return "GT";
      if(/未満|より(?:低い|小さい)|以上ない/.test(word)) return "LT";
      return "GTE";
    }

    function _nlLeadingCondition(body){
      const match=body.match(/^(自分|自身|対象|相手)(?:の|に)(?:(?:このラウンド(?:の|における)))?(速度値|FP|MP|HP|出血|破裂|亀裂|戦慄|荊棘|蓄力|凝魔)(?:威力)?が\s*(?:(\d+)\s*(以上ない|以上(?:ある)?|以下|未満|より高い|より大きい|より低い|より小さい)|(ある|ない))なら[、,，]?\s*(.+)$/);
      if(!match) return {body};
      const [,who,param,value,comparison,exists,rest]=match;
      return {body:rest, condition:{
        source:/自分|自身/.test(who) ? "self" : "target",
        param:/蓄力|凝魔/.test(param) ? param+"_count" : param,
        operator:exists==="ない" ? "EQUALS" : _nlComparison(comparison || ""),
        value:exists==="ない" ? 0 : exists==="ある" ? 1 : Number(value)
      }};
    }
    function _nlPushError(list,column,line,reason){
      list.push({ column, line, reason });
    }
    function _nlParseCosts(lines, errors){
      const costs=[];
      lines.forEach((line)=>{
        const ng=_nlContainsForbiddenTimingWord(line);
        if(ng){
          _nlPushError(errors,"コスト",line,`禁止語彙（${ng}）を含んでいます。`);
          return;
        }
        const matches=[...line.matchAll(/(FP|MP|HP)\s*を\s*(\d+)\s*消費/g)];
        if(!matches.length){
          _nlPushError(errors,"コスト",line,"コストを解釈できません。例: FPを2消費");
          return;
        }
        matches.forEach((m)=>{
          const type=String(m[1]||"").trim();
          const value=Number(m[2]);
          if(!Number.isFinite(value) || value<=0){
            _nlPushError(errors,"コスト",line,"消費値は1以上の整数で指定してください。");
            return;
          }
          costs.push({ type, value });
        });
      });
      return costs;
    }
    function _nlResolveBuffIdByName(rawName){
      const name=String(rawName||"").replace(/[「」"']/g,"").trim();
      if(!name) return "";
      const refs=Array.isArray(REF.buff_refs)?REF.buff_refs:[];
      const exact=refs.find((b)=>String(b?.name||"").trim()===name);
      if(exact?.id) return String(exact.id);
      const starts=refs.find((b)=>String(b?.name||"").trim().startsWith(name));
      if(starts?.id) return String(starts.id);
      const fallback={
        "加速":"Bu-11",
        "減速":"Bu-12",
        "挑発":"Bu-01",
        "行動不能":"Bu-04",
        "出血遷延":"Bu-08",
        "蓄力":"Bu-30",
        "凝魔":"Bu-31",
        "震盪":"Bu-29"
      };
      return String(fallback[name]||"");
    }
    function _nlResolveSummonTemplate(rawName, errors, columnName, rawLine){
      const name=String(rawName||"").replace(/[「」"']/g,"").trim();
      if(!name){
        _nlPushError(errors,columnName,rawLine,"召喚テンプレート名またはIDが必要です。");
        return null;
      }
      const refs=Array.isArray(REF.summon_refs)?REF.summon_refs:[];
      const matches=refs.filter((row)=>{
        const id=String(row?.id||"").trim();
        const displayName=String(row?.name||"").trim();
        return id===name || displayName===name;
      });
      if(matches.length===0){
        _nlPushError(errors,columnName,rawLine,`召喚テンプレート「${name}」は登録されていません。`);
        return null;
      }
      if(matches.length>1){
        _nlPushError(errors,columnName,rawLine,`召喚テンプレート「${name}」が複数一致しました。IDで指定してください。`);
        return null;
      }
      return matches[0];
    }
    function _nlExtractStackSumStateNames(rawText){
      const src=String(rawText||"");
      const rows=[...src.matchAll(/(出血|破裂|亀裂|戦慄|荊棘)/g)].map((m)=>String(m[1]||""));
      const names=[];
      rows.forEach((name)=>{ if(name && !names.includes(name)) names.push(name); });
      return names;
    }
    function _nlBuildStackSumParam(rawText){
      const names=_nlExtractStackSumStateNames(rawText);
      if(!names.length) return "";
      return `状態異常スタック合計:${names.join(",")}`;
    }
    function _nlParseTriggerLine(rawLine, errors, columnName, inheritedTiming="HIT"){
      if(/この効果で付与されたスキルは\d+回まで使用可能/.test(rawLine)) return [];
      if(/(蓄力|凝魔).*不足.*効果は発生しない/.test(rawLine)) return [];
      const t=_nlExtractTiming(rawLine);
      if(t.error){
        _nlPushError(errors,columnName,rawLine,t.error);
        return null;
      }
      t.timing ??= inheritedTiming;
      const {body,condition:leadingCondition}=_nlLeadingCondition(t.body ?? rawLine);
      const explicitTarget=body.includes("対象") || body.includes("相手");
      const explicitSelf=body.includes("自分") || body.includes("自身");
      const target=explicitTarget ? "target" : "self";
      const defaultApplyTarget=explicitSelf ? "self" : "target";

      let m;
      const out=[];
      const seen=new Set();
      const add=(e)=>{
        if(!e) return;
        if(leadingCondition && !e.condition) e.condition=leadingCondition;
        const sig=JSON.stringify(e);
        if(seen.has(sig)) return;
        seen.add(sig);
        out.push(e);
      };
      if(/^\d+\s*ラウンド継続$/.test(body)) return out;
      if(/^\(最大(?:で)?\s*\d+\)?$/.test(body)) return out;


      m=body.match(/(?:自分|自身)(?:に|は|が)?\s*(\d+)\s*ダメージ(?:を)?(?:受ける|受け|被る|くらう)|(?:自分|自身)に\s*(\d+)\s*ダメージ/);
      if(m){
        const selfDamage = Number(m[1] || m[2] || 0);
        if(selfDamage > 0) add({ timing:t.timing, type:"APPLY_STATE", target:"self", state_name:"HP", value:-selfDamage });
      }
      m=body.match(/付与から数えて(\d+)回目のラウンド終了時に自身に破裂爆発を起こす[」"]状態を与える/);
      if(m){
        add({ timing:t.timing, type:"APPLY_BUFF", target:"target", buff_id:"Bu-07", delay:Number(m[1]), lasting:0 });
        return out;
      }
      m=body.match(/(\d+)\s*スタックの震盪を付与/);
      if(m){
        add({ timing:t.timing, type:"APPLY_BUFF", target:defaultApplyTarget, buff_id:_nlResolveBuffIdByName("震盪"), count:Number(m[1]) });
        return out;
      }
      m=body.match(/(\d+)\s*ラウンドの出血遷延を付与/);
      if(m && !/消費/.test(body)){
        add({ timing:t.timing, type:"APPLY_BUFF", target:defaultApplyTarget, buff_id:"Bu-08", count:Number(m[1]) });
        return out;
      }
      if(body.includes("亀裂崩壊")){
        const dmg=body.match(/(\d+)\s*ダメージ/);
        add({ timing: t.timing, type: "CUSTOM_EFFECT", target: "target", value: "亀裂崩壊_DAMAGE", damage_per_fissure: dmg?Number(dmg[1]):3 });
      }
      if(body.includes("破裂爆発")){
        const ruptureBurst={ timing:t.timing, type:"CUSTOM_EFFECT", target:"target", value:"破裂爆発" };
        const ruptureThreshold=body.match(/(?:対象|相手)の破裂が\s*(\d+)\s*以上なら/);
        if(ruptureThreshold){
          ruptureBurst.condition={ source:"target", param:"破裂", operator:"GTE", value:Number(ruptureThreshold[1]) };
        }
        add(ruptureBurst);
      }

      m=body.match(/対象の(?:特徴|タグ)に[「"]([^」"]+)[」"]があるなら[、,，]?\s*(\d+)\s*ダメージを与える/);
      if(m){
        add({
          timing:t.timing,
          type:"DAMAGE_BONUS",
          target:"target",
          value:Number(m[2]),
          condition:{ source:"target", param:"tag_ids", operator:"CONTAINS", value:m[1] }
        });
        return out;
      }

      m=body.match(/次のラウンド開始時[、,，]?\s*[「"]([^」"]+)[」"]\s*(\d+)\s*体を召喚する/);
      if(m){
        const summon=_nlResolveSummonTemplate(m[1],errors,columnName,rawLine);
        if(!summon) return null;
        add({
          timing:"RESOLVE_START",
          type:"SCHEDULE_EFFECT",
          target:"self",
          round_offset:1,
          repeat_count:Number(m[2]),
          effect:{ type:"SUMMON_CHARACTER", summon_template_id:String(summon.id) }
        });
        return out;
      }

      m=body.match(/フィールドに存在する全ての[「"]([^」"]+)[」"]のHPを0にする/);
      if(m){
        const summon=_nlResolveSummonTemplate(m[1],errors,columnName,rawLine);
        if(!summon) return null;
        const tagIds=Array.isArray(summon.tag_ids)
          ? summon.tag_ids.map((tag)=>String(tag||"").trim()).filter(Boolean)
          : [];
        if(!tagIds.length){
          _nlPushError(errors,columnName,rawLine,`召喚テンプレート「${m[1]}」にtag_idsがありません。`);
          return null;
        }
        add({
          timing:"RESOLVE_START",
          type:"CUSTOM_EFFECT",
          target:"FILTERED_CHARACTERS",
          value:"DEAL_TARGET_MAX_HP_DAMAGE",
          character_filter:{
            team:"same_team",
            required_tag_ids:tagIds,
            alive:true,
            placed:true
          }
        });
        return out;
      }

      m=body.match(/存在していた[「"]([^」"]+)[」"]が1体につき\s*(\d+)[、,，]?\s*このラウンドで(?:自分|自身)が使うスキルの(基礎威力|マッチ威力)をアップする/);
      if(m){
        const summon=_nlResolveSummonTemplate(m[1],errors,columnName,rawLine);
        if(!summon) return null;
        const tagIds=Array.isArray(summon.tag_ids)
          ? summon.tag_ids.map((tag)=>String(tag||"").trim()).filter(Boolean)
          : [];
        if(!tagIds.length){
          _nlPushError(errors,columnName,rawLine,`召喚テンプレート「${m[1]}」にtag_idsがありません。`);
          return null;
        }
        add({
          timing:"RESOLVE_START",
          type:"APPLY_BUFF_FROM_CHARACTER_COUNT",
          target:"self",
          buff_name:`${tagIds.length === 1 ? tagIds[0] : String(summon.name||summon.id)}吸収`,
          lasting:1,
          delay:0,
          value_per_character:Number(m[2]),
          apply_to:m[3].includes("マッチ")?"match":"base",
          character_filter:{
            team:"same_team",
            required_tag_ids:tagIds,
            alive:true,
            placed:true
          }
        });
        return out;
      }
      if(body.includes("出血氾濫")) add({ timing: t.timing, type: "CUSTOM_EFFECT", target: /(?:自分|自身)に出血氾濫/.test(body) ? "self" : "target", value: "出血氾濫" });
      if(body.includes("戦慄殺到")) add({ timing: t.timing, type: "CUSTOM_EFFECT", target: "target", value: "戦慄殺到" });
      if(body.includes("荊棘飛散")) add({ timing: t.timing, type: "CUSTOM_EFFECT", target: "target", value: "荊棘飛散" });

      m=body.match(/(?:対象|相手)の(?:特徴|タグ)に\s*[「『"“]?([^」』"”]+?)[」』"”]?\s*(?:がある|が含まれる|を持つ|を持っている)なら.*?(?:その|対象の|相手の)?最大HPと(?:同じ値|同値)のダメージ/);
      if(m){
        const tagName=String(m[1]||"").trim();
        if(tagName){
          add({
            timing:t.timing,
            type:"CUSTOM_EFFECT",
            target:"target",
            value:"DEAL_TARGET_MAX_HP_DAMAGE",
            condition:{ source:"target", param:"tag_ids", operator:"CONTAINS", value:tagName }
          });
        }
      }
      if(body.includes("血漿転化")){
        add({
          timing:t.timing,
          type:"CONVERT_STACK_RESOURCE_VARIANT",
          target:"self",
          buff_name:"凝魔",
          to_variant:"blood_plasma",
          require_count_gte:1
        });
      }
      if(body.includes("爆破誘導") || body.includes("W-81")){
        add({
          timing:t.timing,
          type:"CONVERT_STACK_RESOURCE_VARIANT",
          target:"self",
          buff_name:"蓄力",
          to_variant:"burst_guidance",
          require_count_gte:1
        });
      }
      if(out.length && !/を付与|を得る|ダメージ|減少|回復|解除|再使用/.test(body)) return out;

      m=body.match(/(対象|相手)の([出血破裂亀裂戦慄荊棘・、，,\/\sと及び]+)の合計\s*(\d+)\s*につき\s*(\d+)\s*[、,，]\s*(自分|自身|対象|相手)の?(FP|MP|HP)\s*を?\s*回復/);
      if(m){
        const sourceParam=_nlBuildStackSumParam(m[2]);
        const recoverTarget=(m[5]==="自分"||m[5]==="自身")?"self":"target";
        if(sourceParam){
          add({
            timing: t.timing,
            type: "APPLY_STATE_PER_N",
            target: recoverTarget,
            source: "target",
            source_param: sourceParam,
            per_N: Number(m[3]),
            state_name: m[6],
            value: Number(m[4]),
          });
        }
      }
      m=body.match(/(対象|相手)の([出血破裂亀裂戦慄荊棘・、，,\/\sと及び]+)の合計(?:値)?\s*(\d+)\s*につき\s*(\d+)\s*[、,，]?\s*(蓄力|凝魔)\s*を得る(?:.*?最大(?:で)?\s*(\d+))?/);
      if(m){
        const sourceParam=_nlBuildStackSumParam(m[2]);
        const perN=Number(m[3]);
        const gainPerStep=Number(m[4]);
        const buffName=String(m[5]||"").trim();
        const buffId=_nlResolveBuffIdByName(buffName);
        const maxCount=Math.max(1, Number(m[6]||9999));
        if(sourceParam && buffId && perN>0 && gainPerStep>0){
          add({
            timing:t.timing,
            type:"APPLY_BUFF_PER_N",
            target:"self",
            source:"target",
            source_param:sourceParam,
            per_N:perN,
            value:gainPerStep,
            buff_id:buffId,
            max_count:maxCount
          });
        }
      }
      m=body.match(/(?:自分|自身)の?失ったHP\s*(\d+)\s*につき[、,，]?\s*(蓄力|凝魔)\s*(\d+)\s*を得る(?:.*?最大(?:で)?\s*(\d+))?/);
      if(m){
        const perN=Number(m[1]);
        const buffName=String(m[2]||"").trim();
        const gainPerStep=Number(m[3]);
        const buffId=_nlResolveBuffIdByName(buffName);
        const maxCount=Math.max(1, Number(m[4]||9999));
        if(buffId && perN>0 && gainPerStep>0){
          add({
            timing:t.timing,
            type:"APPLY_BUFF_PER_N",
            target:"self",
            source:"self",
            source_param:"lost_hp",
            per_N:perN,
            value:gainPerStep,
            buff_id:buffId,
            max_count:maxCount
          });
        }
      }
      m=body.match(/(?:自分|自身)の?失ったHP\s*(\d+)\s*につき\s*(\d+)\s*[、,，]?\s*(蓄力|凝魔)\s*を得る(?:.*?最大(?:で)?\s*(\d+))?/);
      if(m){
        const perN=Number(m[1]);
        const gainPerStep=Number(m[2]);
        const buffName=String(m[3]||"").trim();
        const buffId=_nlResolveBuffIdByName(buffName);
        const maxCount=Math.max(1, Number(m[4]||9999));
        if(buffId && perN>0 && gainPerStep>0){
          add({
            timing:t.timing,
            type:"APPLY_BUFF_PER_N",
            target:"self",
            source:"self",
            source_param:"lost_hp",
            per_N:perN,
            value:gainPerStep,
            buff_id:buffId,
            max_count:maxCount
          });
        }
      }

      m=body.match(/対象の(出血|破裂|亀裂|戦慄)\s*(\d+)\s*につき.*?(出血|破裂|亀裂|戦慄)\s*(\d+)\s*を付与(?:\s*\(?最大(?:で)?\s*(\d+)\)?)?/);
      if(m){
        const row={ timing: t.timing, type: "APPLY_STATE_PER_N", target: "target", source: "target", source_param: m[1], per_N: Number(m[2]), state_name: m[3], value: Number(m[4]) };
        if(m[5]) row.max_value=Number(m[5]);
        add(row);
        return out;
      }
      m=body.match(/(自分|自身)の(出血|破裂|亀裂|戦慄)\s*(\d+)\s*につき\s*(\d+)\s*の(\d+)\s*ラウンド継続する(出血|破裂|亀裂|戦慄)\s*を付与/);
      if(m){
        add({ timing:t.timing, type:"APPLY_STATE_PER_N", target:"target", source:"self", source_param:m[2], per_N:Number(m[3]), state_name:m[6], value:Number(m[4]), rounds:Number(m[5]) });
      }

      let matchedConsumeApplyState = false;
      m=body.match(/(蓄力|凝魔)\s*(\d+)\s*を消費し[、,，]?\s*(?:(対象|相手|自分|自身)に?)?\s*(\d+)\s*ラウンド(?:の)?\s*(出血|破裂|亀裂|戦慄|荊棘)\s*(-?\d+)\s*を付与/);
      if(m){
        const applyTargetWord = m[3] || "";
        const applyTarget = (applyTargetWord==="自分" || applyTargetWord==="自身") ? "self" : "target";
        add({
          timing:t.timing,
          type:"CONSUME_BUFF_COUNT_FOR_GAIN",
          target:"self",
          buff_name:m[1],
          consume_required:Math.max(1, Number(m[2])),
          gains:[{
            type:"APPLY_STATE",
            target:applyTarget,
            state_name:m[5],
            value:Number(m[6]),
            rounds:Math.max(1, Number(m[4]))
          }]
        });
        matchedConsumeApplyState = true;
      }

      m=body.match(/(\d+)\s*ラウンド.*?(出血|破裂|亀裂|戦慄|荊棘)\s*(-?\d+)\s*を付与/);
      let matchedRoundStateApply = false;
      if(m && !matchedConsumeApplyState){
        matchedRoundStateApply = true;
        add({ timing: t.timing, type: "APPLY_STATE", target: defaultApplyTarget, state_name: m[2], value: Number(m[3]), rounds: Number(m[1]) });
      }

      m=body.match(/(出血|破裂|亀裂|戦慄|荊棘|FP|MP|HP)\s*(-?\d+)\s*を付与/);
      if(m && !matchedRoundStateApply && !matchedConsumeApplyState){
        add({ timing: t.timing, type: "APPLY_STATE", target: defaultApplyTarget, state_name: m[1], value: Number(m[2]) });
      }
      m=body.match(/(出血|破裂|亀裂|戦慄|荊棘|FP|MP|HP)\s*(-?\d+)\s*を与える/);
      if(m){
        add({ timing: t.timing, type: "APPLY_STATE", target, state_name: m[1], value: Number(m[2]) });
      }

      let matchedConsumeGain = false;
      m=body.match(/(蓄力|凝魔)\s*(?:(\d+)\s*を|を\s*(\d+))\s*消費し[、,，]?\s*(?:(?:自分|自身)の)?\s*(FP|MP|HP)\s*を\s*(-?\d+)\s*(得る|獲得|回復)/);
      if(m){
        const consumeN=Math.max(1, Number(m[2] || m[3]));
        const gainType=m[4];
        const gainValue=Number(m[5]);
        if(Number.isFinite(gainValue)){
          add({
            timing:t.timing,
            type:"CONSUME_BUFF_COUNT_FOR_GAIN",
            target:"self",
            buff_name:m[1],
            consume_required:consumeN,
            gains:[{ type:gainType, value:gainValue }]
          });
          matchedConsumeGain = true;
        }
      }
      m=body.match(/(FP|MP|HP)\s*を\s*(-?\d+)\s*得る/);
      if(m && !matchedConsumeGain){
        add({ timing: t.timing, type: "APPLY_STATE", target, state_name: m[1], value: Number(m[2]) });
      }
      m=body.match(/(FP|MP|HP)\s*を\s*(-?\d+)\s*獲得/);
      if(m && !matchedConsumeGain){
        add({ timing: t.timing, type: "APPLY_STATE", target, state_name: m[1], value: Number(m[2]) });
      }
      m=body.match(/(MP|HP)\s*を\s*(\d+)\s*回復/);
      if(m && !matchedConsumeGain){
        add({ timing: t.timing, type: "APPLY_STATE", target, state_name: m[1], value: Number(m[2]) });
      }
      m=body.match(/(MP|HP)\s*を\s*(\d+)\s*減少/);
      if(m){
        add({ timing: t.timing, type: "APPLY_STATE", target: "target", state_name: m[1], value: -Number(m[2]) });
      }
      if(body.includes("減少させた分だけ自身のMPを回復する")){
        add({ timing: t.timing, type: "APPLY_STATE", target: "self", state_name: "MP", value: 6 });
      }
      m=body.match(/次にこのキャラクターが付与する亀裂の値\+?(\d+)/);
      if(m){
        add({ timing:t.timing, type:"APPLY_BUFF", target:"self", buff_id:"Bu-41", lasting:999, count:1, data:{ value:Number(m[1]), display_name:"突き崩す（亀裂付与量アップ単発）" } });
      }
      if(body.includes("与えたダメージの値") && body.includes("HPを回復")){
        add({ timing: t.timing, type: "DRAIN_HP", target: "self", value: 1 });
      }

      let matchedConsumeApplyBuff = false;
      m=body.match(/(蓄力|凝魔)\s*(\d+)\s*を消費し[、,，]?\s*(?:(対象|相手|自分|自身)に?)?\s*(\d+)\s*ラウンド(?:の)?\s*(加速|減速|挑発|行動不能|震盪|蓄力|凝魔|出血遷延)\s*を付与/);
      if(m){
        const consumeBuffName = m[1];
        const consumeRequired = Math.max(1, Number(m[2]));
        const applyTargetWord = m[3] || "";
        const applyRounds = Math.max(1, Number(m[4]));
        const applyBuffName = m[5];
        const applyTarget = (applyTargetWord==="自分" || applyTargetWord==="自身") ? "self" : "target";
        const applyBuffId = _nlResolveBuffIdByName(applyBuffName);
        if(applyBuffId){
          add({
            timing:t.timing,
            type:"CONSUME_BUFF_COUNT_FOR_GAIN",
            target:"self",
            buff_name:consumeBuffName,
            consume_required:consumeRequired,
            gains:[{
              type:"APPLY_BUFF",
              target:applyTarget,
              buff_id:applyBuffId,
              lasting:applyRounds
            }]
          });
          matchedConsumeApplyBuff = true;
        }
      }

      m=body.match(/(Bu-\d+)\s*を付与/);
      if(m){
        const row={ timing: t.timing, type: "APPLY_BUFF", target: defaultApplyTarget, buff_id: m[1] };
        const lasting=body.match(/(\d+)\s*ラウンド/);
        if(lasting) row.lasting=Number(lasting[1]);
        const count=body.match(/(\d+)\s*スタック/);
        if(count) row.data={ count: Number(count[1]) };
        add(row);
      }
      m=body.match(/(Bu-\d+)\s*を解除/);
      if(m){
        add({ timing: t.timing, type: "REMOVE_BUFF", target, buff_id: m[1] });
      }
      let matchedConditionalStackBuffGain = false;
      m=body.match(/(?:対象|相手)(?:に|の)?(出血|破裂|亀裂|戦慄|荊棘)(?:が\s*(\d+)\s*以上|がある)なら.*?(蓄力|凝魔)\s*(\d+)\s*を(付与|得る|獲得)/);
      if(m){
        const bId=_nlResolveBuffIdByName(m[3]);
        if(bId){
          add({
            timing:t.timing,
            type:"APPLY_BUFF",
            target:(m[5]==="得る" || m[5]==="獲得" || /自分|自身/.test(body)) ? "self" : "target",
            buff_id:bId,
            data:{ count:Number(m[4]) },
            condition:{ source:"target", param:m[1], operator:"GTE", value:Number(m[2]||1) }
          });
          matchedConditionalStackBuffGain = true;
        }
      }
      m=body.match(/\[\[[^\]]*?(加速|減速|挑発|行動不能|震盪|蓄力|凝魔|出血遷延)[^\]]*?\]\]\s*を?\s*(\d+)?\s*(付与|得る)/);
      if(!m){
        m=body.match(/(加速|減速|挑発|行動不能|震盪|蓄力|凝魔|出血遷延)\s*(\d+)?\s*を(付与|得る)/);
      }
      if(!m){
        m=body.match(/(加速|減速|挑発|行動不能|震盪|蓄力|凝魔|出血遷延)\s*を?\s*(\d+)\s*(付与|得る)/);
      }
      if(m){
        // "Xにつき...蓄力を得る" は APPLY_BUFF_PER_N で先に解釈済み。
        // ここで no-count の蓄力/凝魔を拾うと重複付与になるため抑止する。
        if(!m[2] && /につき/.test(body) && (m[1]==="蓄力" || m[1]==="凝魔")){
          m = null;
        }
      }
      if(m && !matchedConsumeApplyBuff && !matchedConditionalStackBuffGain){
        const bId=_nlResolveBuffIdByName(m[1]);
        if(bId){
          const action = m[3];
          const count = m[2];
          const row={ timing:t.timing, type:"APPLY_BUFF", target:action==="得る"?"self":defaultApplyTarget, buff_id:bId };
          if(count) row.data={ count:Number(count) };
          if(/次のラウンド/.test(body)){ row.lasting=1; row.delay=1; }
          add(row);
        }
      }
      m=body.match(/対象に(\d+)\s*ダメージ/);
      if(m){
        add({ timing:t.timing, type:"DAMAGE_BONUS", target:"target", value:Number(m[1]) });
      }
      m=body.match(/消費した亀裂\s*(\d+)\s*につき\s*(\d+)\s*ダメージ/);
      if(m){
        const per=Math.max(1, Number(m[1]));
        const dmg=Number(m[2]);
        add({ timing:t.timing, type:"CUSTOM_EFFECT", target:"target", value:"亀裂崩壊_DAMAGE", damage_per_fissure: Math.max(1, Math.floor(dmg/per)) });
      }
      m=body.match(/^(\d+)\s*ダメージ(?:を与える)?$/);
      if(m && leadingCondition){
        add({ timing:t.timing, type:"DAMAGE_BONUS", target:"target", value:Number(m[1]) });
      }
      if(/行動不能になる/.test(body)){
        add({ timing:t.timing, type:"APPLY_BUFF", target:"self", buff_id:"Bu-04", lasting:1, delay:1 });
      }
      for(const correction of body.matchAll(/(?:(自分|自身|対象|相手)の)?(物理補正|魔法補正)\s*([+\-−]\s*\d+)/g)){
        const [,who,stat,delta]=correction;
        const val=Number(delta.replace(/\s+/g,"").replace("−","-"));
        const buffId=stat==="物理補正" ? (val>=0?"Bu-36":"Bu-37") : (val>=0?"Bu-38":"Bu-39");
        const row={ timing:t.timing, type:"APPLY_BUFF", target:/対象|相手/.test(who || "")?"target":"self", buff_id:buffId, data:{ value:Math.abs(val) } };
        const lasting=body.match(/(\d+)\s*ラウンド後まで/);
        const delay=body.match(/(\d+)\s*ラウンド後に/);
        if(lasting) row.lasting=Number(lasting[1])+1;
        else if(delay || /次のラウンド/.test(body)){
          row.lasting=1;
          row.delay=delay ? Number(delay[1]) : 1;
        }
        add(row);
      }
      m=body.match(/対象が守備スキルを使用しているとき.*?基礎威力\s*([+\-−]\s*\d+)/);
      if(m){
        add({ timing:t.timing, type:"MODIFY_BASE_POWER", target:"target", value:Number(String(m[1]).replace(/\s+/g,"").replace("−","-")), condition:{ source:"target_skill", param:"tags", operator:"CONTAINS", value:skillTagNames.automatic.GUARD } });
      }
      m=body.match(/対象に.*?被ダメージ時.*?出血\s*(\d+)\s*を得る.*?状態/);
      if(m){
        add({ timing:t.timing, type:"APPLY_BUFF", target:"target", buff_id:"Bu-47", data:{ value:Number(m[1]), display_name:"抉られた傷" } });
      }
      m=body.match(/(蓄力|凝魔)\s*(\d+)\s*を消費し.*?(基礎威力|マッチ威力)\s*([+\-−]\s*\d+)/);
      if(m){
        const buffName=m[1];
        const consumeN=Math.max(1, Number(m[2]));
        const applyTo=m[3].includes("マッチ")?"match":"base";
        const delta=Number(String(m[4]).replace(/\s+/g,"").replace("−","-"));
        if(Number.isFinite(delta) && delta!==0){
          if(delta % consumeN === 0 && !/\(固定\)$/.test(body)){
            add({
              timing:t.timing,
              type:"CONSUME_BUFF_COUNT_FOR_POWER",
              target:"self",
              buff_name:buffName,
              consume_max:consumeN,
              value_per_stack:(delta/consumeN),
              apply_to:applyTo,
              min_consume:consumeN
            });
          }else{
            add({
              timing:t.timing,
              type:applyTo==="match"?"MODIFY_MATCH_POWER":"MODIFY_BASE_POWER",
              target:"self",
              value:delta,
              condition:{ source:"self", param:`${buffName}_count`, operator:"GTE", value:consumeN }
            });
            add({
              timing:t.timing,
              type:"CONSUME_BUFF_COUNT_FOR_GAIN",
              target:"self",
              buff_name:buffName,
              consume_required:consumeN,
              gains:[]
            });
          }
        }
      }
      m=body.match(/(使用する)?(攻撃|守備)スキルの(基礎威力|マッチ威力|威力)\s*([+\-−]\s*\d+)/);
      if(m){
        const val=Number(String(m[4]).replace(/\s+/g,"").replace("−","-"));
        const buffId=(m[2]==="攻撃") ? (val>=0?"Bu-32":"Bu-34") : (val>=0?"Bu-33":"Bu-35");
        const data={ value:Math.abs(val) };
        if(m[3]==="マッチ威力") data.apply_to="match";
        add({ timing:t.timing, type:"APPLY_BUFF", target:!m[1] && body.includes("対象")?"target":"self", buff_id:buffId, data, lasting:1, delay:0 });
      }
      m=body.match(/[「"]([^」"]+)[」"]\s*(\d+)?\s*体?を召喚する/);
      if(m){
        const summon=_nlResolveSummonTemplate(m[1],errors,columnName,rawLine);
        if(!summon) return null;
        add({
          timing:t.timing,
          type:"SUMMON_CHARACTER",
          target:"self",
          summon_template_id:String(summon.id),
          repeat_count:Number(m[2]||1)
        });
      }else if(/召喚する/.test(body)){
        _nlPushError(errors,columnName,rawLine,"召喚テンプレート名と個数を明記してください。");
        return null;
      }
      m=body.match(/味方全体.*?([A-Z]-\d+).*?伝授.*?(\d+)回まで/);
      if(m){
        add({ timing:t.timing, type:"GRANT_SKILL", target:"ALL_OTHER_ALLIES", skill_id:m[1], grant_mode:"usage_count", uses:Number(m[2]), overwrite:true });
      }
      m=body.match(/味方全体.*?([A-Z]-\d+).*?伝授/);
      if(m){
        add({ timing:t.timing, type:"GRANT_SKILL", target:"ALL_OTHER_ALLIES", skill_id:m[1], grant_mode:"usage_count", uses:2, overwrite:true });
      }
      m=body.match(/自分の(出血|破裂|亀裂|戦慄)の二倍の値の(出血|破裂|亀裂|戦慄)を対象に付与/);
      if(m){
        add({ timing:t.timing, type:"APPLY_STATE_PER_N", target:"target", source:"self", source_param:m[1], per_N:1, state_name:m[2], value:2 });
      }
      m=body.match(/(対象|相手)の(出血|破裂|亀裂|戦慄)威力を2倍にする/);
      if(m){
        add({ timing:t.timing, type:"MULTIPLY_STATE", target:"target", state_name:m[2], value:2.0 });
      }
      m=body.match(/自分の凝魔を可能な限り消費し\(最大で(\d+)\).*?(基礎威力|マッチ威力)を上昇/);
      if(m){
        add({ timing:t.timing, type:"CONSUME_BUFF_COUNT_FOR_POWER", target:"self", buff_name:"凝魔", consume_max:Number(m[1]), value_per_stack:1, apply_to:m[2].includes("マッチ")?"match":"base", min_consume:1 });
      }
      m=body.match(/このラウンドで自分が付与する亀裂の値に\+?(\d+)/);
      if(m){
        add({ timing:t.timing, type:"APPLY_BUFF", target:"self", buff_id:"Bu-40", lasting:1, data:{ value:Number(m[1]) } });
      }
      m=body.match(/([^\s、。]+)\s*(\d+)\s*を(付与|得る)/);
      if(m && !/(出血|破裂|亀裂|戦慄|荊棘|FP|MP|HP|Bu-\d+|加速|減速|挑発|行動不能|震盪|蓄力|凝魔|出血遷延)/.test(m[1])){
        const bName=m[1];
        const bId=_nlResolveBuffIdByName(bName);
        if(bId){
          const row={ timing: t.timing, type: "APPLY_BUFF", target: m[3]==="得る"?"self":target, buff_id: bId, data:{ count: Number(m[2]) } };
          if(/次のラウンド/.test(body)){ row.lasting=1; row.delay=1; }
          const lasting=body.match(/(\d+)\s*ラウンド/);
          if(lasting && !row.lasting){ row.lasting=Number(lasting[1]); row.delay=0; }
          add(row);
        }
      }

      m=body.match(/受けるダメージを(\d+)%上げ/);
      if(m){
        const row={ timing:t.timing, type:"APPLY_BUFF", target:"target", buff_id:"Bu-43", data:{ value:Number(m[1]) } };
        if(/次のラウンド/.test(body)){ row.lasting=1; row.delay=1; }
        add(row);
      }
      m=body.match(/受けるダメージ\s*([+\-−]\s*\d+)\s*%/);
      if(m){
        const val=Number(String(m[1]).replace(/\s+/g,"").replace("−","-"));
        if(Number.isFinite(val)){
          const row={ timing:t.timing, type:"APPLY_BUFF", target:"target", buff_id:(val>=0?"Bu-43":"Bu-44"), data:{ value:Math.abs(val) } };
          if(/次のラウンド/.test(body)){ row.lasting=1; row.delay=1; }
          add(row);
        }
      }
      m=body.match(/受けるダメージを(\d+)%下げ/);
      if(m){
        const row={ timing:t.timing, type:"APPLY_BUFF", target:"target", buff_id:"Bu-44", data:{ value:Number(m[1]) } };
        if(/次のラウンド/.test(body)){ row.lasting=1; row.delay=1; }
        add(row);
      }
      m=body.match(/与えるダメージを(\d+)%上げ/);
      if(m){
        const row={ timing:t.timing, type:"APPLY_BUFF", target:"self", buff_id:"Bu-45", data:{ value:Number(m[1]) } };
        if(/次のラウンド/.test(body)){ row.lasting=1; row.delay=1; }
        add(row);
      }
      m=body.match(/与えるダメージ\s*([+\-−]\s*\d+)\s*%/);
      if(m){
        const val=Number(String(m[1]).replace(/\s+/g,"").replace("−","-"));
        if(Number.isFinite(val)){
          const row={ timing:t.timing, type:"APPLY_BUFF", target:"self", buff_id:(val>=0?"Bu-45":"Bu-46"), data:{ value:Math.abs(val) } };
          if(/次のラウンド/.test(body)){ row.lasting=1; row.delay=1; }
          add(row);
        }
      }
      m=body.match(/与えるダメージを(\d+)%下げ/);
      if(m){
        const row={ timing:t.timing, type:"APPLY_BUFF", target:"self", buff_id:"Bu-46", data:{ value:Number(m[1]) } };
        if(/次のラウンド/.test(body)){ row.lasting=1; row.delay=1; }
        add(row);
      }
      m=body.match(/ダメージ(?:固定)?\s*([+\-]\s*\d+|\d+)/);
      if(m){
        const hasSemanticDamageBuff = /受けるダメージ|与えるダメージ/.test(body);
        if(!hasSemanticDamageBuff){
          const n=Number(String(m[1]).replace(/\s+/g,""));
          if(Number.isFinite(n)) add({ timing: t.timing, type: "DAMAGE_BONUS", target: "target", value: n });
        }
      }
      if(body==="このダイスを再使用") add({ timing:t.timing, type:"REUSE_DIE" });
      else if(body.includes("再使用")){
        if(/(?:FP|MP|HP)を\d+消費/.test(body)){
          _nlPushError(errors,columnName,rawLine,"再使用にFP・MP・HPのコストは付けられません。");
          return null;
        }
        const max=(body.match(/(\d+)(?:回|度)まで/)||[])[1];
        const stack=(body.match(/(凝魔|蓄力)(\d+)を消費/) || body.match(/(凝魔|蓄力)を(\d+)消費/));
        const row={ timing: t.timing, type: "USE_SKILL_AGAIN", target:stack?"self":"target", max_reuses:Number(max || 1) };
        if(stack) row.stack_reuse_cost={ buff_name:stack[1], value:Number(stack[2]) };
        add(row);
      }

      if(/次のラウンド/.test(body)){
        out.forEach((e)=>{
          if(!e || e.type!=="APPLY_BUFF") return;
          e.lasting ??= 1;
          e.delay ??= 1;
        });
      }

      if(out.length) return out;
      _nlPushError(errors,columnName,rawLine,"効果を解釈できません。対応している文型で記述してください。");
      return null;
    }
    function _nlParseNotes(lines, errors){
      const pb=[];
      const hardDice=[];
      const effects=[];
      const tags=new Set();
      lines.forEach((line)=>{
        const limit=line.match(/^\(?最大(?:で)?\s*(\d+)\)?$/);
        const previous=pb.at(-1);
        if(limit && previous?.operation==="PER_N_BONUS"){
          if(previous.value>=0) previous.max_bonus=Number(limit[1]);
          else previous.min_bonus=-Number(limit[1]);
          return;
        }
        const ng=_nlContainsForbiddenTimingWord(line);
        if(ng){
          _nlPushError(errors,"特記",line,`禁止語彙（${ng}）を含んでいます。`);
          return;
        }
        if(/マッチ不可/.test(line)) tags.add(skillTagNames.manual.UNMATCHABLE);
        if(/非ダメージ/.test(line)) tags.add(skillTagNames.manual.NO_DAMAGE);
        if(/対象を選択しない/.test(line)) tags.add(skillTagNames.manual.SELF_TARGET);
        if(/宝石の加護/.test(line)) tags.add(skillTagNames.manual.GEM_PROTECT);
        const hard=line.match(/^\(?強硬スキル[:：]\s*([①-⑳]+)\)?$/);
        if(hard){
          hardDice.push(...[...hard[1]].map(dieNumber).sort((a,b)=>a-b));
          return;
        }
        if(/強硬スキル/.test(line)){
          _nlPushError(errors,"特記",line,"強硬にするダイスを「(強硬スキル:①)」の形で書いてください。");
          return;
        }
        if(/牽制スキル/.test(line)) tags.add(skillTagNames.manual.FEINT);
        if(/同陣営指定/.test(line)) tags.add(skillTagNames.manual.ALLY_TARGET);
        if(/このスキルは対象を選択しない/.test(line)){ tags.add(skillTagNames.manual.SELF_TARGET); return; }
        if(/非ダメージスキル/.test(line)){ tags.add(skillTagNames.manual.NO_DAMAGE); return; }
        if(/^\(?(宝石の加護|マッチ不可|牽制スキル)\)?$/.test(line)) return;
        if(/^マッチ不可・非ダメージ$/.test(line)) return;
        if(/^同陣営指定スキル$/.test(line)) return;
        const explicit=_nlExtractTiming(line);
        if(explicit.timing){
          effects.push(..._nlParseTimed(line, errors, "特記", explicit.timing, explicit.die));
          return;
        }
        let m=line.match(/(対象|相手|メインターゲット)の([出血破裂亀裂戦慄荊棘・、，,\/\sと及び]+)の合計が?(\d+)以上(?:あるなら)?[、,，]?\s*(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)/);
        if(m){
          const applyTo=m[4].includes("ダイス")?"dice":(m[4].includes("マッチ")?"match":"base");
          const stackParam=_nlBuildStackSumParam(m[2]);
          if(stackParam){
            pb.push({
              operation:"FIXED",
              value:Number(String(m[5]).replace(/\s+/g,"").replace("−","-")),
              apply_to:applyTo,
              condition:{ source:"target", param:stackParam, operator:"GTE", value:Number(m[3]) }
            });
            return;
          }
        }
        m=line.match(/(対象|相手|メインターゲット)の([出血破裂亀裂戦慄荊棘・、，,\/\sと及び]+)の合計が?(\d+)\s*あるごとに.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)(?:.*?最大(?:で)?\s*(\d+))?/);
        if(m){
          const applyTo=m[4].includes("ダイス")?"dice":(m[4].includes("マッチ")?"match":"base");
          const stackParam=_nlBuildStackSumParam(m[2]);
          if(stackParam){
            const row={
              operation:"PER_N_BONUS",
              source:"target",
              param:stackParam,
              per_N:Number(m[3]),
              value:Number(String(m[5]).replace(/\s+/g,"").replace("−","-")),
              apply_to:applyTo
            };
            if(m[6]){
              if(row.value>=0) row.max_bonus=Number(m[6]);
              else row.min_bonus=-Number(m[6]);
            }
            pb.push(row);
            return;
          }
        }
        m=line.match(/(対象|相手|メインターゲット)に.*?(出血|破裂|亀裂|戦慄)があるなら.*?(基礎威力|マッチ威力)\s*([+＋\-−]\s*\d+)/);
        if(m){
          pb.push({ operation: "FIXED_IF_EXISTS", source: "target", param: m[2], threshold: 1, value: Number(String(m[4]).replace(/\s+/g,"").replace("−","-")), apply_to: m[3].includes("マッチ")?"match":"base" });
          return;
        }
        m=line.match(/(対象|相手|メインターゲット)の(出血|破裂|亀裂|戦慄)\s*(\d+)\s*につき.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)(?:.*?(最大|最小)(?:で)?\s*([+\-−]?\d+))?/);
        if(m){
          const applyTo=m[4].includes("ダイス")?"dice":(m[4].includes("マッチ")?"match":"base");
          const row={ operation: "PER_N_BONUS", source: "target", param: m[2], per_N: Number(m[3]), value: Number(String(m[5]).replace(/\s+/g,"").replace("−","-")), apply_to: applyTo };
          if(m[7]){
            const limit=Number(m[7].replace("−","-"));
            if(m[6]==="最小" || row.value<0) row.min_bonus=-Math.abs(limit);
            else row.max_bonus=limit;
          }
          pb.push(row);
          return;
        }
        m=line.match(/(対象|相手)に(出血|破裂|亀裂|戦慄)がないなら.*?(基礎威力|マッチ威力)\s*([+＋\-−]\s*\d+)/);
        if(m){
          pb.push({
            operation:"FIXED",
            value:Number(String(m[4]).replace(/\s+/g,"").replace("−","-")),
            apply_to:m[3].includes("マッチ")?"match":"base",
            condition:{ source:"target", param:m[2], operator:"EQUALS", value:0 }
          });
          return;
        }
        m=line.match(/(対象|相手)(?:の|に)(出血|破裂|亀裂|戦慄)が(\d+)以上(?:あるなら)?.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)/);
        if(m){
          pb.push({
            operation:"FIXED",
            value:Number(String(m[5]).replace(/\s+/g,"").replace("−","-")),
            apply_to:m[4].includes("ダイス")?"dice":(m[4].includes("マッチ")?"match":"base"),
            condition:{ source:"target", param:m[2], operator:"GTE", value:Number(m[3]) }
          });
          return;
        }
        m=line.match(/(?:このラウンドの)?(自分|自身|対象|相手)の?(速度値|出血|破裂|亀裂|戦慄)が(\d+)(以上|以下|未満|より高い|より大きい|より低い|より小さい)?.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)/);
        if(m){
          const opWord=_nlComparison(m[4] || "");
          pb.push({
            operation:"FIXED",
            value:Number(String(m[6]).replace(/\s+/g,"").replace("−","-")),
            apply_to:m[5].includes("ダイス")?"dice":(m[5].includes("マッチ")?"match":"base"),
            condition:{ source:(m[1]==="自分"||m[1]==="自身")?"self":"target", param:m[2], operator:opWord, value:Number(m[3]) }
          });
          return;
        }
        m=line.match(/速度値が(\d+)以下.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)/);
        if(m){
          pb.push({
            operation:"FIXED",
            value:Number(String(m[3]).replace(/\s+/g,"").replace("−","-")),
            apply_to:m[2].includes("ダイス")?"dice":(m[2].includes("マッチ")?"match":"base"),
            condition:{ source:"target", param:"速度値", operator:"LTE", value:Number(m[1]) }
          });
          return;
        }
        m=line.match(/(自分|自身)に(出血|破裂|亀裂|戦慄)が(\d+)以上ないなら.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)/);
        if(m){
          pb.push({
            operation:"FIXED",
            value:Number(String(m[5]).replace(/\s+/g,"").replace("−","-")),
            apply_to:m[4].includes("ダイス")?"dice":(m[4].includes("マッチ")?"match":"base"),
            condition:{ source:"self", param:m[2], operator:"LT", value:Number(m[3]) }
          });
          return;
        }
        m=line.match(/(自分|自身)に(出血|破裂|亀裂|戦慄)があるなら.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)/);
        if(m){
          pb.push({ operation:"FIXED_IF_EXISTS", source:"self", param:m[2], threshold:1, value:Number(String(m[4]).replace(/\s+/g,"").replace("−","-")), apply_to:m[3].includes("ダイス")?"dice":(m[3].includes("マッチ")?"match":"base") });
          return;
        }
        m=line.match(/(自分|自身)の(出血|破裂|亀裂|戦慄)\s*(\d+)\s*につき.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)(?:.*?(最大|最小)(?:で)?\s*([+\-−]?\d+))?/);
        if(m){
          const applyTo=m[4].includes("ダイス")?"dice":(m[4].includes("マッチ")?"match":"base");
          const row={ operation: "PER_N_BONUS", source:"self", param:m[2], per_N:Number(m[3]), value:Number(String(m[5]).replace(/\s+/g,"").replace("−","-")), apply_to:applyTo };
          if(m[7]){
            const lim=Number(String(m[7]).replace("−","-"));
            if(m[6]==="最小") row.min_bonus=lim;
            else row.max_bonus=Math.abs(lim);
          }
          pb.push(row);
          return;
        }
        m=line.match(/(自分|自身)の(蓄力|凝魔)\s*(\d+)\s*につき.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)(?:.*?(最大|最小)(?:で)?\s*([+\-−]?\d+))?/);
        if(m){
          const applyTo=m[4].includes("ダイス")?"dice":(m[4].includes("マッチ")?"match":"base");
          const row={ operation: "PER_N_BONUS", source:"self", param:`${m[2]}_count`, per_N:Number(m[3]), value:Number(String(m[5]).replace(/\s+/g,"").replace("−","-")), apply_to:applyTo };
          if(m[7]){
            const lim=Number(String(m[7]).replace("−","-"));
            if(m[6]==="最小") row.min_bonus=lim;
            else row.max_bonus=Math.abs(lim);
          }
          pb.push(row);
          return;
        }
        m=line.match(/(自分|自身)に付与された(出血|破裂|亀裂|戦慄)\s*(\d+)\s*につき.*?(基礎威力|マッチ威力|ダイス威力)\s*([+＋\-−]\s*\d+)(?:.*?(最大|最小)(?:で)?\s*([+\-−]?\d+))?/);
        if(m){
          const applyTo=m[4].includes("ダイス")?"dice":(m[4].includes("マッチ")?"match":"base");
          const row={ operation: "PER_N_BONUS", source:"self", param:m[2], per_N:Number(m[3]), value:Number(String(m[5]).replace(/\s+/g,"").replace("−","-")), apply_to:applyTo };
          if(m[7]){
            const lim=Number(String(m[7]).replace("−","-"));
            if(m[6]==="最小") row.min_bonus=lim;
            else row.max_bonus=Math.abs(lim);
          }
          pb.push(row);
          return;
        }
        m=line.match(/(対象|相手)の(出血|破裂|亀裂|戦慄).*?威力.*?値だけ.*?(基礎威力|マッチ威力|ダイス威力)/);
        if(m){
          const row={ operation:"PER_N_BONUS", source:"target", param:m[2], per_N:1, value:1, apply_to:m[3].includes("ダイス")?"dice":(m[3].includes("マッチ")?"match":"base") };
          const max=line.match(/最大(?:で)?\s*(\d+)/);
          if(max) row.max_bonus=Number(max[1]);
          pb.push(row);
          return;
        }
        if(/自滅/.test(line)){
          tags.add(skillTagNames.manual.SELF_DESTRUCT);
          return;
        }
        if(/^このスキルを使用している間[、,，]\s*(?:相手|対象)の破裂威力は減少しない$/.test(line)){
          effects.push({timing:"PRE_MATCH",type:"APPLY_BUFF",target:"target",buff_id:"Bu-06",lasting:1});
          return;
        }
        if(/減少しない/.test(line)){
          return;
        }
        if(!line.trim()) return;
        _nlPushError(errors,"特記",line,"特記を解釈できません。対応文型（条件付き固定加算 / Nごと加算 / timing付き効果）で記述してください。");
      });
      return { power_bonus: pb, effects, tags: Array.from(tags), hard_dice: hardDice };
    }
    function _nlEffectToSeed(effect){
      const known=["timing","type","target","state_name","source","source_param","per_N","value","buff_id","buff_name","skill_id","lasting","delay","summon_template_id","repeat_count","condition"];
      const seed={};
      const extra={};
      Object.entries(effect||{}).forEach(([k,v])=>{
        if(known.includes(k)) seed[k]=v;
        else extra[k]=v;
      });
      if(effect && typeof effect==="object" && effect.data && typeof effect.data==="object"){
        const dn=String(effect.data.display_name||"").trim();
        if(dn) seed.display_name=dn;
      }
      if(Object.keys(extra).length) seed._extra_json=extra;
      return seed;
    }

    const parseList = value => String(value || '').split(',').map(row=>row.trim()).filter(Boolean);
    const number = value => value == null || value === '' || Number.isNaN(Number(value)) ? undefined : Number(value);
    function condition(value) {
      if (!value) return undefined;
      const source=String(value.source || 'self').trim(), param=_nlCleanLine(value.param || ''), operator=String(value.operator || 'GTE').trim();
      const raw=_nlCleanLine(String(value.value ?? ''));
      return source && param && operator && raw !== '' ? {source,param,operator,value:Number.isNaN(Number(raw))?raw:Number(raw)} : undefined;
    }
    // 旧入力行を経由したときの既定値・省略規則も維持する。
    function powerRow(seed) {
      const row={operation:seed.operation || 'FIXED',source:seed.source || 'self'};
      if (seed.param) row.param=_nlCleanLine(seed.param);
      if (seed.apply_to && seed.apply_to !== 'base') row.apply_to=seed.apply_to;
      for (const key of ['value','per_N','threshold','value_per_param','max_bonus','min_bonus']) {
        const value=number(seed[key] ?? (key === 'threshold' ? 1 : ''));
        if (value !== undefined) row[key]=value;
      }
      for (const key of (window.CatalogSkillTextHelp.powerRules[row.operation] || window.CatalogSkillTextHelp.powerRules.FIXED).unused) delete row[key];
      const cond=condition(seed.condition);if(cond)row.condition=cond;
      return row;
    }
    function effectRow(effect) {
      const seed=_nlEffectToSeed(effect);
      const row={timing:seed.timing || 'HIT',type:seed.type || 'APPLY_STATE',target:seed.target || 'target'};
      for (const key of ['state_name','source','source_param','buff_id','buff_name','skill_id','summon_template_id']) {
        const value=String(seed[key] || '').trim();
        if (value) row[key]=['buff_id','skill_id','summon_template_id'].includes(key)?value:_nlCleanLine(value);
      }
      if (seed.value !== undefined && seed.value !== null && String(seed.value).trim() !== '') {
        const value=row.type === 'CUSTOM_EFFECT'?_nlCleanLine(String(seed.value)):number(seed.value);
        if(value !== undefined)row.value=value;
      }
      for(const key of ['per_N','lasting','delay','repeat_count']) {const value=number(seed[key]);if(value !== undefined)row[key]=value;}
      const displayName=_nlCleanLine(String(seed.display_name || '').trim());
      if(displayName)row.data={display_name:displayName};
      const cond=condition(seed.condition);if(cond)row.condition=cond;
      if(seed._extra_json) {
        const extra=JSON.parse(JSON.stringify(seed._extra_json));
        if(extra.data && row.data)extra.data={...row.data,...extra.data};
        Object.assign(row,extra);
      }
      if(row.type === 'APPLY_BUFF' && ['Bu-11','Bu-12'].includes(String(row.buff_id || row.data?.buff_id || '').trim())) {row.lasting ??= 1;row.delay ??= 1;}
      if(row.repeat_count !== undefined && row.repeat_count <= 1)delete row.repeat_count;
      return row;
    }
    function parse(input = {}) {
      const rawCost=String(input.cost || ''), rawTrigger=String(input.trigger || ''), rawNote=String(input.note || ''), rawTags=String(input.tags || '');
      const allErrors=[];
      const splitCost=_nlSplitLines(rawCost);
      const splitTrigger=_nlSplitLines(rawTrigger);
      const splitNote=_nlSplitLines(window.CatalogSkillNotes.withoutCorrectionNote(input.category, rawNote));
      splitCost.errors.forEach(msg=>_nlPushError(allErrors,"コスト",rawCost,msg));
      splitTrigger.errors.forEach(msg=>_nlPushError(allErrors,"発動時効果",rawTrigger,msg));
      splitNote.errors.forEach(msg=>_nlPushError(allErrors,"特記",rawNote,msg));

      const costs=_nlParseCosts(splitCost.lines, allErrors);
      const triggerEffects=[];
      const triggerTags=[];
      let timing="HIT", die;
      for(const line of splitTrigger.lines){
        const explicit=_nlExtractTiming(line);
        if(explicit.timing) ({timing,die}=explicit);
        const body=explicit.body ?? line;
        const last=triggerEffects.at(-1);
        const duration=body.match(/^(\d+)\s*ラウンド継続$/);
        const max=body.match(/^\(?最大(?:で)?\s*(\d+)\)?$/);
        const reuse=body.match(/^\(?この効果による再使用は(?:\d+ラウンドに)?(\d+)(?:回|度)まで\)?$/);
        const fissureDamage=body.match(/^消費した亀裂\s*(\d+)\s*につき\s*(\d+)\s*ダメージ$/);
        const fissureBurst=body.match(/^消費した亀裂\s*(\d+)\s*につき\s*(\d+)\s*回[、,，]\s*破裂爆発$/);
        if(duration && last?.type==="APPLY_BUFF"){
          last.lasting=Number(duration[1]);
        }else if(max && last?.type==="APPLY_STATE_PER_N"){
          last.max_value=Number(max[1]);
        }else if(max && last?.type==="APPLY_BUFF_PER_N"){
          last.max_count=Number(max[1]);
        }else if(reuse && last?.type==="USE_SKILL_AGAIN"){
          last.max_reuses=Number(reuse[1]);
        }else if(fissureDamage && last?.value==="亀裂崩壊_DAMAGE"){
          last.damage_per_fissure=Math.max(1,Math.floor(Number(fissureDamage[2])/Math.max(1,Number(fissureDamage[1]))));
        }else if(fissureBurst && last?.value==="亀裂崩壊_DAMAGE"){
          delete last.damage_per_fissure;
          last.value="FISSURE_COLLAPSE";
          last.data={cost_per_trigger:Number(fissureBurst[1]),trigger_ratio:Number(fissureBurst[2]),triggered_effect:"破裂爆発"};
        }else if(/この破裂爆発は対象の破裂威力を半分にする/.test(body) && last?.value==="破裂爆発"){
          last.rupture_remainder_ratio=0.5;
        }else if(/^(?:その後[、,，]\s*)?ラウンド終了$/.test(body)){
          triggerTags.push(skillTagNames.manual.ROUND_END);
        }else{
          triggerEffects.push(..._nlParseTimed(line, allErrors, "発動時効果", timing, die));
        }
      }
      const noteParsed=_nlParseNotes(splitNote.lines, allErrors);


      if(allErrors.length) return {rule:null,errors:allErrors};
      const tags=new Set(parseList(rawTags));
      triggerTags.forEach(tag=>tags.add(tag));
      (noteParsed.tags || []).forEach(tag=>tags.add(String(tag)));
      const mergedEffects=[...triggerEffects,...noteParsed.effects];
      const rule={schema:'skill_json_rule_v2'};
      const id=String(input.id || '').trim();if(id)rule.id=id;
      const cleanedTags=parseList(_nlCleanLine([...tags].join(', ')));if(cleanedTags.length)rule.tags=cleanedTags;
      let targetScope=input.target_scope ?? 'opposing_team';
      if(mergedEffects.some(effect=>effect?.type==='DAMAGE_BONUS' && effect?.condition?.source==='target' && effect?.condition?.param==='tag_ids'))targetScope='any';
      if(targetScope)rule.target_scope=targetScope;
      if(costs.length)rule.cost=costs;
      if(noteParsed.hard_dice.length)rule.hard_dice=noteParsed.hard_dice;
      rule.power_bonus=(noteParsed.power_bonus || []).map(powerRow);
      rule.effects=mergedEffects.map(effectRow);
      return {rule,errors:[]};
    }
    return {parse, plain:_normalizeGlossaryMarkup};
  }
  async function copyJSON(text, clipboard) {
    if(!clipboard?.writeText) throw new Error('クリップボードを利用できません。JSON欄からコピーしてください。');
    await clipboard.writeText(text);
  }
  // キーの並び、値が無いのと空の配列・空のオブジェクトの違いをそろえて比べる。
  // target_scope は文章からではなく画面からの引き渡しで決まるので比べない。
  const empty = value => value === undefined || (Array.isArray(value) && !value.length) || (value && typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length);
  function normal(value) {
    if (Array.isArray(value)) return value.map(normal);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().filter(key => key !== 'target_scope' && !empty(value[key])).map(key => [key, normal(value[key])]));
    }
    return value;
  }
  const same = (a, b) => JSON.stringify(normal(a)) === JSON.stringify(normal(b));

  // 書き方が違うだけで、戦闘での意味が同じものをそろえる（既定の値・重なった項目・説明だけの項目）。
  // 文章の読み取りが空の文章から作る中身のない効果も、ここで落として別に数える。
  function meaning(rule) {
    if (rule != null && (typeof rule !== 'object' || Array.isArray(rule))) return {rule, blanks:0};
    const copy = JSON.parse(JSON.stringify(rule || {}));
    const blank = effect => effect?.type === 'APPLY_STATE' && effect.state_name === undefined && effect.value === undefined;
    const blanks = Array.isArray(copy.effects) ? copy.effects.filter(blank).length : 0;
    if (Array.isArray(copy.effects)) copy.effects = copy.effects.filter(effect => !blank(effect)).map(effect => {
      if (effect === null || typeof effect !== 'object' || Array.isArray(effect)) return effect;
      const row = { ...effect };
      if (row.stat === row.state_name) delete row.stat;
      delete row.flavor;
      if (row.target === 'target') delete row.target;
      if (row.type === 'USE_SKILL_AGAIN' && row.max_reuses === 1) delete row.max_reuses;
      if (row.delay === 0) delete row.delay;
      if (row.lasting === -1) delete row.lasting;
      if (row.apply_to === 'base') delete row.apply_to;
      if (row.data && typeof row.data === 'object') {
        row.data = { ...row.data };
        if (row.data.count !== undefined && row.count === undefined) { row.count = row.data.count; delete row.data.count; }
        if (row.data.buff_id === row.buff_id) delete row.data.buff_id;
        delete row.data.display_name;
        if (row.data.apply_to === 'base') delete row.data.apply_to;
      }
      return row;
    });
    // 戦闘はタイミングごとに効果を処理する。同じタイミングの順序は保つ。
    if (Array.isArray(copy.effects)) copy.effects.sort((a, b) => String(a?.timing).localeCompare(String(b?.timing)));
    if (Array.isArray(copy.power_bonus)) copy.power_bonus = copy.power_bonus.map(bonus => {
      if (bonus === null || typeof bonus !== 'object' || Array.isArray(bonus)) return bonus;
      const row = { ...bonus };
      row.operation = row.operation ?? row.operator ?? 'FIXED';
      delete row.operator;
      const condition = row.condition;
      if (row.operation === 'FIXED_IF_EXISTS' && !condition && row.source && row.param) {
        row.condition = {source: row.source, param: row.param, operator: 'GTE', value: row.threshold ?? 1};
        row.operation = 'FIXED';
        delete row.source;
        delete row.param;
        delete row.threshold;
      }
      if (row.threshold === 1) delete row.threshold;
      if (row.apply_to === 'base') delete row.apply_to;
      return row;
    });
    if (Array.isArray(copy.tags)) copy.tags.sort();
    return { rule: copy, blanks };
  }

  const sameMeaning = (a, b) => same(meaning(a).rule, meaning(b).rule);
  function readPayload(reader, payload, texts = payload) {
    const rule = payload.特記処理 || {};
    return reader.parse({category:payload.分類, cost:texts.コスト, trigger:texts.発動時効果, note:texts.特記,
      tags:Array.isArray(rule.tags) ? rule.tags.join(',') : '', id:rule.id, target_scope:rule.target_scope});
  }

  const textFields = ['コスト', '発動時効果', '特記'];

  function createWriter(references = {}) {
    const timingNames = {PRE_MATCH:'使用時', HIT:'的中時', HIT_UNBROKEN:'破壊されずに的中時', WIN:'マッチ勝利時', CURB_SUCCESS:'牽制成功時', LOSE:'マッチ敗北時',
      END_ROUND:'ラウンド終了時', END_MATCH:'マッチ終了時', RESOLVE_START:'戦闘開始時', UNOPPOSED:'一方攻撃時'};
    const states = ['出血','破裂','亀裂','戦慄','荊棘'];
    const resources = ['FP','MP','HP'];
    const places = {base:'基礎威力', dice:'ダイス威力', match:'マッチ威力'};
    const operators = {GTE:'以上', LTE:'以下', LT:'未満', GT:'より高い'};
    const corrections = {'Bu-36':['物理補正',1], 'Bu-37':['物理補正',-1], 'Bu-38':['魔法補正',1], 'Bu-39':['魔法補正',-1]};
    const glossary = new Map((references.glossary_refs || []).map(row=>[row.display_name || row.name, row.id || row.term_id]));
    const buffs = new Map((references.buff_refs || []).map(row=>[row.id,row.name]));
    const skills = new Map((references.skill_refs || []).map(row=>[row.id,row.name]));
    const summons = references.summon_refs || [];
    const summonName = id => summons.find(row=>row.id === id)?.name;
    const filteredSummon = filter => summons.find(row=>row.tag_ids?.length && same(row.tag_ids,filter?.required_tag_ids));
    const link = name => glossary.get(name) ? `[[${glossary.get(name)}|${name}]]` : name;
    const header = (timing, die) => `(${die ? dieMark(die) : ''}${link(timingNames[timing])}):`;
    const who = target => target === 'self' ? '自分' : '対象';
    const param = name => String(name || '').replace(/_count$/, '');
    const signed = value => Number(value) < 0 ? String(value) : `+${value}`;
    const duration = n => `${n}${link('ラウンド')}`;
    const buffName = row => buffs.get(row.buff_id) || row.buff_name;
    const max = n => n == null ? '' : `(最大で${n})`;
    const stackSum = name => typeof name === 'string' && name.startsWith('状態異常スタック合計:') ? name.split(':')[1].split(',').map(link).join('と') : null;
    const reader = createReader(references);
    const plain = reader.plain;

    function conditionText(condition) {
      if (!condition) return '';
      const name = link(param(condition.param));
      if (condition.operator === 'EQUALS' && condition.value === 0) return `${who(condition.source)}に${name}がないなら、`;
      if (condition.operator === 'GTE' && condition.value === 1 && states.includes(condition.param)) return `${who(condition.source)}に${name}があるなら、`;
      const op = operators[condition.operator];
      return op ? `${who(condition.source)}の${name}が${condition.value}${op}なら、` : null;
    }

    function buffSentence(row) {
      const self = row.target === 'self', name = buffName(row);
      const count = row.count ?? row.data?.count, value = row.data?.value;
      const correction = corrections[row.buff_id];
      if (correction && value != null) {
        const when = row.delay === 1 ? `次の${link('ラウンド')}で`
          : row.delay > 1 ? `${duration(row.delay)}後に`
          : row.lasting > 1 ? `${duration(row.lasting - 1)}後まで、` : '';
        return `${when}${who(row.target)}の${link(correction[0])}${signed(correction[1] * value)}`;
      }
      switch (row.buff_id) {
        case 'Bu-04': return self ? `次の${link('ラウンド')}で、行動不能になる` : null;
        case 'Bu-06': return `このスキルを使用している間、相手の${link('破裂')}${link('威力')}は減少しない`;
        case 'Bu-07': return `対象に、「付与から数えて${row.delay}回目の${link('ラウンド')}終了時に自身に${link('破裂爆発')}を起こす」状態を与える`;
        case 'Bu-08': return `${who(row.target)}に${duration(count)}の${link(name)}を付与`;
        case 'Bu-32':
        case 'Bu-33': {
          const category = link(row.buff_id === 'Bu-32' ? '攻撃' : '守備');
          const match = row.data?.apply_to === 'match';
          return self ? `このラウンドで、自分の使用する${category}スキルの${link(match ? 'マッチ威力' : '基礎威力')}${signed(value)}`
            : `対象に、ラウンド終了時まで${category}スキルの${link(match ? 'マッチ威力' : '威力')}${signed(value)}の効果を与える`;
        }
        case 'Bu-40': return `このラウンドで自分が付与する${link('亀裂')}の値に${signed(value)}`;
        case 'Bu-41': return `次にこのキャラクターが付与する${link('亀裂')}の値${signed(value)}`;
        case 'Bu-43': return `${row.delay === 1 ? '次の'+link('ラウンド')+'で、' : ''}${who(row.target)}が受けるダメージを${value}%上げる`;
        case 'Bu-47': return `対象に、「スキルで被ダメージ時${link('出血')}${value}を得る」状態を与える。${duration(row.lasting)}継続`;
        default: break;
      }
      if (!name) return null;
      if (['蓄力','凝魔'].includes(name) && self) return `${link(name)}${count ?? 1}を得る`;
      if (row.delay === 1 && row.lasting === 1) return `${who(row.target)}に次の${link('ラウンド')}で${link(name)}${count ?? ''}を付与`;
      return count && row.lasting > 1 ? `${self ? '自分に' : ''}${count}スタックの${link(name)}を付与。${duration(row.lasting)}継続` : null;
    }

    function customSentence(row) {
      switch (row.value) {
        case '亀裂崩壊_DAMAGE': return `${link('亀裂崩壊')}。消費した${link('亀裂')}1につき${row.damage_per_fissure ?? 3}ダメージ`;
        case 'FISSURE_COLLAPSE':
          return row.data?.triggered_effect === '破裂爆発'
            ? `${link('亀裂崩壊')}。消費した${link('亀裂')}${row.data.cost_per_trigger}につき${row.data.trigger_ratio}回、${link('破裂爆発')}` : null;
        case '破裂爆発':
          return row.rupture_remainder_ratio === 0.5
            ? `${link('破裂爆発')}。この${link('破裂爆発')}は対象の${link('破裂')}${link('威力')}を半分にする` : link('破裂爆発');
        case '出血氾濫': return `${row.target === 'self' ? '自分に' : ''}${link(row.value)}`;
        case '戦慄殺到':
        case '荊棘飛散': return link(row.value);
        case 'DEAL_TARGET_MAX_HP_DAMAGE': {
          const summon = filteredSummon(row.character_filter);
          if (row.target === 'FILTERED_CHARACTERS' && summon) return `フィールドに存在する全ての「${summon.name}」のHPを0にする`;
          return row.condition?.param === 'tag_ids' ? `対象の特徴に「${row.condition.value}」があるなら、その最大HPと同じ値のダメージを与える` : null;
        }
        default: return null;
      }
    }

    function sentence(row) {
      const self = row.target === 'self';
      switch (row.type) {
        case 'APPLY_STATE': {
          const {state_name:name,value} = row;
          if (states.includes(name) && value > 0) return `${self ? '自分に' : ''}${row.rounds ? duration(row.rounds)+'の' : ''}${link(name)}${value}を付与`;
          if (resources.includes(name)) {
            if (self && value > 0) return `${name}を${value}${name === 'FP' ? '得る' : '回復する'}`;
            if (self && name === 'HP' && value < 0) return `自身に${-value}ダメージ`;
            if (!self && value < 0) return `相手の${name}を${-value}減少させる`;
          }
          return null;
        }
        case 'APPLY_BUFF': return buffSentence(row);
        case 'DAMAGE_BONUS':
          if (row.condition?.param === 'tag_ids') return `対象の特徴に「${row.condition.value}」があるなら、${row.value}ダメージを与える`;
          return `対象に${row.value}ダメージ`;
        case 'CUSTOM_EFFECT': return customSentence(row);
        case 'MODIFY_BASE_POWER':
          return row.condition?.source === 'target_skill'
            ? `対象が${link('守備')}スキルを使用しているとき、そのスキルの${link('基礎威力')}${signed(row.value)}` : null;
        case 'USE_SKILL_AGAIN': {
          const stack = row.stack_reuse_cost;
          return `${stack ? `自分の${link(stack.buff_name)}${stack.value}を消費し、` : ''}このスキルを${link('再使用')}。(この効果による再使用は${row.max_reuses ?? 1}回まで)`;
        }
        case 'REUSE_DIE': return `このダイスを${link('再使用')}`;
        case 'CONSUME_BUFF_COUNT_FOR_GAIN': {
          const gain = row.gains?.length === 1 && row.gains[0];
          if (!gain) return null;
          const resource = link(row.buff_name);
          if (resources.includes(gain.type)) return `${resource}を${row.consume_required}消費し、${gain.type}を${gain.value}${gain.type === 'MP' || gain.type === 'HP' ? '回復する' : '得る'}`;
          const inner = gain.type === 'APPLY_BUFF' && buffName(gain)
            ? `${who(gain.target)}に${duration(gain.lasting)}の${link(buffName(gain))}を付与` : sentence(gain);
          return inner === null ? null : `自分の${resource}${row.consume_required}を消費し、${inner}`;
        }
        case 'CONSUME_BUFF_COUNT_FOR_POWER':
          return `自分の${link(row.buff_name)}を可能な限り消費し${max(row.consume_max)}、消費した値だけこのスキルの${link(places[row.apply_to ?? 'base'])}を上昇させる`;
        case 'APPLY_STATE_PER_N': {
          const cap = row.max_value == null ? '' : '。'+max(row.max_value);
          if (row.source === 'self' && row.rounds) return `自分の${link(row.source_param)}${row.per_N}につき${row.value}の${duration(row.rounds)}継続する${link(row.state_name)}を付与${cap}`;
          if (row.source === 'self' && row.per_N === 1 && row.value === 2) return `自分の${link(row.source_param)}の二倍の値の${link(row.state_name)}を対象に付与`;
          if (row.source === 'target') return `対象の${link(row.source_param)}${row.per_N}につき${link(row.state_name)}${row.value}を付与${cap}`;
          return null;
        }
        case 'APPLY_BUFF_PER_N': {
          const total = stackSum(row.source_param), name = buffName(row);
          const source = total ? `対象の${total}の合計値` : row.source_param === 'lost_hp' ? '自分の失ったHP' : null;
          return source && name ? `${source}${row.per_N}につき${row.value}、${link(name)}を得る${row.max_count === 9999 ? '' : '。'+max(row.max_count)}` : null;
        }
        case 'MULTIPLY_STATE': return `対象の${link(row.state_name)}${link('威力')}を${row.value}倍にする`;
        case 'DRAIN_HP': return '与えたダメージの値、自分のHPを回復する';
        case 'CONVERT_STACK_RESOURCE_VARIANT':
          return ({blood_plasma:link('血漿転化'), burst_guidance:link('爆破誘導')})[row.to_variant] || null;
        case 'SUMMON_CHARACTER': {
          const name = summonName(row.summon_template_id);
          return name ? `「${name}」${row.repeat_count ?? 1}体を${link('召喚')}する` : null;
        }
        case 'GRANT_SKILL': {
          const name = skills.get(row.skill_id);
          return name ? `自身を除く味方全体に「[[SKILL:${row.skill_id}|${row.skill_id}:${name}]]」を${link('伝授')}する。この効果で付与されたスキルは${row.uses}回まで使用可能` : null;
        }
        case 'SCHEDULE_EFFECT': {
          const name = summonName(row.effect?.summon_template_id);
          return name ? `次の${link('ラウンド開始時')}、「${name}」${row.repeat_count}体を${link('召喚')}する` : null;
        }
        case 'APPLY_BUFF_FROM_CHARACTER_COUNT': {
          const summon = filteredSummon(row.character_filter);
          return summon ? `存在していた「${summon.name}」が1体につき${row.value_per_character}、このラウンドで自身が使うスキルの${link(places[row.apply_to ?? 'base'])}をアップする` : null;
        }
        default: return null;
      }
    }

    function bonusSentence(row) {
      const operation = row.operation ?? row.operator ?? 'FIXED';
      const place = link(places[row.apply_to ?? 'base']);
      const limit = row.min_bonus == null ? max(row.max_bonus) : `(最小で${row.min_bonus})`;
      const adjustment = `このスキルの${place}${signed(row.value)}${limit}`;
      const name = link(param(row.param));
      if (operation === 'PER_N_BONUS') return `${who(row.source)}の${name}${row.per_N}につき、${adjustment}`;
      if (operation === 'FIXED_IF_EXISTS') {
        const threshold = row.threshold ?? 1;
        return threshold === 1 ? `${who(row.source)}に${name}があるなら、${adjustment}`
          : `${who(row.source)}の${name}が${threshold}以上なら、${adjustment}`;
      }
      if (operation === 'FIXED' && row.condition) {
        if (row.condition.source === 'self' && row.condition.operator === 'LT' && states.includes(row.condition.param)) {
          return `自分に${link(row.condition.param)}が${row.condition.value}以上ないなら、${adjustment}`;
        }
        const prefix = conditionText(row.condition);
        return prefix === null ? null : prefix+adjustment;
      }
      return null;
    }

    function paired(power, consumption) {
      const condition = power.condition;
      return ['MODIFY_BASE_POWER','MODIFY_MATCH_POWER'].includes(power.type) && power.target === 'self'
        && consumption?.type === 'CONSUME_BUFF_COUNT_FOR_GAIN' && consumption.target === 'self' && !consumption.gains?.length
        && condition?.source === 'self' && condition.operator === 'GTE' && condition.value === consumption.consume_required
        && condition.param === consumption.buff_name+'_count';
    }

    function describe(rows) {
      const groups = new Map();
      for (const row of rows) {
        if (!groups.has(row?.timing)) groups.set(row?.timing, []);
        groups.get(row?.timing).push(row);
      }
      return [...groups.values()].flatMap(group=>{
        const descriptions = [];
        for (let index=0; index<group.length; index++) {
          const row = group[index];
          if (row?.type === 'REVEAL_PASSIVE') {
            const receiver = {self:'自分', ALL_ALLIES:'味方全体', ALL_OTHER_ALLIES:'自分以外の味方全体',
              ALL_ENEMIES:'敵全体', ALL:'場の全員'}[row.target] || '対象';
            descriptions.push({row,members:[row],note:!timingNames[row.timing],text:receiver + 'の伏せたパッシブを明かす'});
            continue;
          }
          const next = group[index+1];
          const pair = row && paired(row,next);
          const members = pair ? [row,next] : [row];
          if (pair) index++;
          const innerCondition = row?.condition?.param === 'tag_ids' || row?.condition?.source === 'target_skill';
          const prefix = innerCondition || pair ? '' : conditionText(row?.condition);
          const body = pair ? `${link(next.buff_name)}${next.consume_required}を消費し、このスキルの${link(row.type === 'MODIFY_BASE_POWER' ? '基礎威力' : 'マッチ威力')}${signed(row.value)}${row.value % next.consume_required === 0 ? '(固定)' : ''}`
            : row && sentence(row);
          const note = row?.type === 'APPLY_BUFF' && row.buff_id === 'Bu-06';
          const written = timingNames[row?.timing] && body && prefix !== null && (row.die === undefined || validDie(row.die)) ? prefix+body : null;
          const text = written && row.limit ? written.replace(/(?=。)|$/, `(${row.limit}回まで)`) : written;
          const parsed = text ? reader.parse(note ? {note:text} : {trigger:header(row.timing,row.die)+text}) : null;
          descriptions.push({row,members,note,text:parsed?.rule && sameMeaning({effects:members},{effects:parsed.rule.effects}) ? text : null});
        }
        return descriptions;
      });
    }

    function write(payload) {
      const rule = payload.特記処理 ?? {};
      const unknown = [];
      if (typeof rule !== 'object' || Array.isArray(rule)) unknown.push({unreadable:'特記処理'});
      const group = new Map();
      const notes = [];
      const parsedOriginal = readPayload(reader,payload);
      // 設定にない未対応の原文も、置き換える前に手で補う箇所として知らせる。
      for (const error of parsedOriginal.errors) unknown.push({unreadable:error.line});
      if (window.CatalogSkillNotes.omitsCorrection(payload.分類,payload.特記)) notes.push(catalogNoCorrectionNotes[payload.分類].replace(/。$/,''));
      if (rule.hard_dice !== undefined) {
        const hard = rule.hard_dice;
        if (Array.isArray(hard) && hard.length && hard.every(validDie)) notes.push(`(${link(skillTagNames.automatic.HARD)}:${hard.map(dieMark).join('')})`);
        else unknown.push({unreadable:'強硬のダイス'});
      }
      for (const bonus of Array.isArray(rule.power_bonus) ? rule.power_bonus : []) {
        const text = bonus && bonusSentence(bonus);
        const parsed = text && reader.parse({note:text});
        if (parsed?.rule && sameMeaning({power_bonus:[bonus]},{power_bonus:parsed.rule.power_bonus})) notes.push(text);
        else unknown.push(bonus);
      }
      for (const item of describe(Array.isArray(rule.effects) ? rule.effects : [])) {
        if (item.text === null) unknown.push(...item.members);
        else if (item.note) notes.push(item.text);
        else {
          if (!group.has(item.row.timing)) group.set(item.row.timing, []);
          const runs = group.get(item.row.timing);
          if (!runs.length || runs.at(-1).die !== item.row.die) runs.push({die:item.row.die, lines:[]});
          runs.at(-1).lines.push(item.text);
        }
      }
      const costs = [];
      for (const row of Array.isArray(rule.cost) ? rule.cost : []) {
        if (resources.includes(row?.type) && Number.isInteger(row.value) && row.value > 0 && Object.keys(row).length === 2) costs.push(`${row.type}を${row.value}消費`);
        else unknown.push(row);
      }
      if (Array.isArray(rule.tags) && rule.tags.includes(skillTagNames.manual.ROUND_END)) {
        const timing = [...group.keys()].at(-1) || 'HIT';
        if (!group.get(timing)?.length) group.set(timing, [{lines:[]}]);
        group.get(timing).at(-1).lines.push('その後、'+link(skillTagNames.manual.ROUND_END));
      }
      for (const key of ['effects','power_bonus','cost']) {
        if (rule[key] !== undefined && !Array.isArray(rule[key])) unknown.push({unreadable:key});
      }
      return {コスト:costs.length ? header('PRE_MATCH')+costs.join('。')+'。' : '',
        発動時効果:[...group].flatMap(([timing,runs])=>runs.map(({die,lines})=>header(timing,die)+lines.join('。')+'。')).join(''),
        特記:notes.length ? notes.join('。')+'。' : '', unknown};
    }
    return {write, describe, plain};
  }

  function renderComparison(payload, generated, plain, schemas) {
    const {charDiff, side} = window.CatalogReview;
    const h = window.CatalogGlossary.escape;
    const rows = textFields.map(key=>{
      const before = plain(payload[key]), after = plain(generated[key]);
      const same = alikeText(payload[key],generated[key],plain);
      const parts = same ? null : charDiff(before,after);
      return {key,same,left:parts ? side(parts,'del') : h(before),right:parts ? side(parts,'ins') : h(after)};
    });
    const take = (key,label)=>`<button type="button" class="cat-button" data-action="writer-take" data-writer-field="${key}">${label}</button>`;
    const unknown = generated.unknown;
    const warnings = unknown.length ? `<div class="cat-callout cat-writer-unknown"><p>文にできない設定が${unknown.length}件あります。作った文章には入らないので、その文は手で書いてください。</p><ul>${unknown.map(row=>`<li>${h(row?.unreadable || (row?.type && row?.timing ? window.CatalogSkillEffects.summary(row,schemas) : 'この設定（JSON を見てください）'))}</li>`).join('')}</ul></div>` : '';
    const column = (label,content)=>`<div><span class="cat-caption">${label}</span><p class="cat-writer-text">${content || '（空）'}</p></div>`;
    return `<div class="cat-writer-result"><div class="cat-writer-bar"><p class="cat-caption">欄ごとに置き換えます。置き換えても保存はしません。</p>${rows.some(row=>!row.same) ? take('all','違う欄をすべて置き換える') : ''}<button type="button" class="cat-button" data-action="writer-close">閉じる</button></div>
      ${warnings}${rows.map(row=>`<section class="cat-writer-row"><div class="cat-writer-head"><strong>${row.key}</strong>${row.same ? '<span class="cat-caption">同じです</span>' : take(row.key,'作った文章に置き換える')}</div><div class="cat-writer-pair">${column('今の文章',row.left)}${column('効果から作った文章',row.right)}</div></section>`).join('')}</div>`;
  }

  function alikeText(before, after, plain) {
    const normalize = text=>plain(text).replace(/\s+/g,'').replace(/。$/,'');
    return normalize(before) === normalize(after);
  }

  function renderForm(payload, tags, result, references) {
    const h = window.CatalogGlossary.escape;
    const fields = [['コスト', 'コスト'], ['発動時効果', '発動時効果'], ['特記', '特記']];
    const how = '下の3つの欄を読み取り、コスト・補正・効果を作り直します。今の設定は置き換わり、保存はしません。';
    const outcome = !result ? '<div class="cat-text-result" role="status"></div>' : result.errors.length
      ? `<div class="cat-text-result is-error" role="status"><p>読み取れない行が${result.errors.length}件あります。効果は変えていません。</p><ul class="cat-text-errors">${result.errors.map(error => `<li><strong>${h(error.column)}</strong><blockquote>${h(error.line)}</blockquote><span>${h(error.reason)}</span></li>`).join('')}</ul></div>`
      : `<div class="cat-text-result is-done" role="status"><p>効果を作りました。確かめる節：</p><div class="cat-actions"><button type="button" class="cat-button" data-section="cost">コスト</button><button type="button" class="cat-button" data-section="bonus">補正</button><button type="button" class="cat-button" data-section="effects">効果</button></div></div>`;
    return `<section class="cat-text-editor"><h3 class="cat-heading-info">文章から効果を作る${window.CatalogInfo.render('文章から効果を作る', how)}</h3>
      <div class="cat-text-run"><button type="button" class="cat-button" data-action="text-build">文章を読み取って効果を作る</button></div>${outcome}
      ${fields.map(([key, label]) => `<label class="cat-field cat-field-wide">${label}<textarea data-catalog-text ${key === '発動時効果' ? window.CatalogSkillDice.attribute(payload) : ''}data-field="${key}" rows="3">${h(payload[key] ?? '')}</textarea><span class="cat-field-error" id="cat-error-${key}"></span></label>`).join('')}
      <label class="cat-field">タグ（カンマ区切り）<input id="cat-text-tags" value="${h(tags)}"></label>
      ${window.CatalogSkillTextHelp.render(references)}</section>`;
  }
  window.CatalogSkillText={createReader,createWriter,copyJSON,renderForm,empty,same,meaning,sameMeaning,readPayload,textFields,renderComparison,alikeText};
})();
