'use strict'
const BattleSim = (() => {
  const sum = xs => xs.reduce((s,x)=>s+x,0)
  const pos = x => Math.max(0,x)
  function fear(original,n) {
    const faces = original.slice()
    const limit = Math.min(n,sum(faces.map(x=>Math.min(3,x))))
    let spent = 0
    while (spent < limit) {
      for (let i=faces.length-1; i>=0 && spent<limit; i--) {
        if (faces[i] && original[i]-faces[i]<3) {
          faces[i]--
          spent++
        }
      }
    }
    return {faces,spent}
  }
  // 増減は整数パーセント。整数のまま合算して最後に一度だけ割る。
  function damage(p,flat,out,inc,r) {
    return pos(Math.floor((p+flat)*pos(100+sum(out))*pos(100+sum(inc))/10000)-r)
  }
  // 状態異常と付与効果の名前。値はキャラクター側の項目。
  const states={亀裂:'fissure',破裂:'rupture',荊棘:'thorn',重絡:'tangle',戦慄:'fear'}
  const labels={normal:'通常',bonus:'能力補正',crack:'亀裂',prick:'荊棘',extra:'追加'}
  function side(id,s) {
    const status=Object.fromEntries(Object.values(states).map(k=>[k,s[k]??0]))
    return {id,hp:s.hp??120,barrier:s.barrier??0,...status,inc:s.inc??[],r:s.r??0,
      win:0,loss:0,reward:0,uses:0,spent:0,gain:0,absorbed:0,breaks:0,real:0,over:0,raw:0,
      normal:0,bonus:0,crack:0,prick:0,extra:0,
      expired:0,skipped:0,stopped:0,eligible:0,hits:[],avoids:0,kept:0}
  }
  function play(c,roll,effects,trace=true) {
    const a=side('A',c.a), b=side('B',c.b)
    const result={a,b,log:[],clashes:0,draw:0}
    const die=f=>f===0?0:roll(f)
    const down=()=>a.hp<=0||b.hp<=0
    function emit(type,fields={}) {
      if(trace) result.log.push({type,...fields})
    }
    function prepare(owner,s,role) {
      const {faces,spent}=fear(s.faces.map(x=>pos(x+(s.dice??0))),owner.fear)
      const on=(s.on??[]).map(x=>({...x,used:0}))
      if(on.some(x=>x.type==='再使用'&&!x.limit)) throw Error('再使用には回数の上限を指定してください')
      if(on.some(x=>x.type==='再使用'&&!x.die)) throw Error('再使用には対象の打を指定してください')
      // live は残存、back は攻撃時に復帰する強硬。どちらも元の位置（0始まり）。
      const skill={owner,role,faces,spent,on,had:owner.fear,before:owner.spent,live:faces.map((_,i)=>i),back:[],
        hard:(s.hard??[]).map(x=>x-1),curb:!!s.curb,
        base:pos(s.base),cap:pos(s.cap??0),m:s.m??0,flat:s.flat??0,out:s.out??[]}
      owner.uses++
      emit('使用',{側:owner.id,役割:role,基礎:skill.base,面数:faces.slice(),補正面:skill.cap,マッチ威力:skill.m,
        強硬:skill.hard.map(i=>i+1),牽制:skill.curb,戦慄:spent})
      return skill
    }
    function settle(s) {
      // 使い始めの戦慄のうち、ほかの技がまだ消費していない分だけを減らす。新しく付いた分は残す。
      const spent=Math.min(s.spent,pos(s.had-(s.owner.spent-s.before)))
      s.owner.fear-=spent
      s.owner.spent+=spent
      if(s.role!=='attack') wither(s.owner)
      emit('精算',{側:s.owner.id,消費:spent,戦慄残:s.owner.fear})
    }
    function draw(s,capped=true) {
      const x=s.faces.map((f,i)=>s.live.includes(i)?die(f):0), cap=capped?die(s.cap):0
      return {x,cap,p:s.base+sum(x)+cap}
    }
    function lose(s,enemy) {
      const i=s.live.pop()
      if(s.hard.includes(i) && !enemy.curb) s.back.push(i)
    }
    const order=s=>[...s.live,...s.back].sort((x,y)=>x-y)
    function wither(t) {
      if(!t.thorn) return
      if(t.tangle) emit('状態',{対象:t.id,重絡:--t.tangle})
      else emit('状態',{対象:t.id,荊棘:t.thorn=0})
    }
    function prick(t) {
      if(!t.thorn) return
      apply(t,t.thorn,'prick')
      wither(t)
    }
    function decide(w,l) {
      if(w) {
        w.owner.win++
        w.owner.reward++
        l.owner.loss++
        if(w.role==='attack'){
          l.owner.eligible++
          if(!order(w).includes(w.faces.length-1)) l.owner.stopped++
        }
      } else result.draw++
      emit('決着',{勝者:w?.owner.id??'引き分け',報酬と敗北記録:w?1:0})
      if(w) effects?.match?.({winner:w.owner,loser:l.owner,emit})
    }
    function apply(t,n,key,label=labels[key]) {
      const absorbed=Math.min(t.barrier,n)
      const real=Math.min(t.hp,n-absorbed)
      const over=n-absorbed-real
      t[key]+=n
      t.raw+=n
      t.absorbed+=absorbed
      t.barrier-=absorbed
      t.hp-=real
      t.real+=real
      t.over+=over
      if(absorbed && !t.barrier) t.breaks++
      emit(label,{対象:t.id,算出:n,吸収:absorbed,残壁:t.barrier,減少:real,過剰:over,HP:t.hp})
      return real
    }
    // 的中時効果。条件は的中時点の亀裂で判定する。返り値は [HP減少, 再使用するか]。
    function trigger(s,t,i,fissure) {
      let real=0, again=false
      for(const x of s.on) {
        if(x.die && x.die!==i+1 || fissure<(x.fissure??0) || x.limit && x.used>=x.limit) continue
        x.used++
        if(x.type==='再使用') again=true
        else if(x.type==='追加') real+=apply(t,x.value,'extra')
        else if(x.type==='破裂爆発') {
          const n=t.rupture
          t.rupture=0
          if(n) {
            emit('状態',{対象:t.id,破裂:0})
            real+=apply(t,n,'extra','破裂爆発')
          }
        } else {
          t[states[x.type]]+=x.value
          emit('付与',{対象:t.id,[x.type]:t[states[x.type]]})
        }
      }
      return [real,again]
    }
    function strike(s,t,d,e,out=s.out) {
      const actor=s.owner
      const queue=order(s)
      let p=s.base, landed=false
      if(e) e.owner.avoids++
      emit('攻撃',{側:actor.id,打:queue.map(i=>i+1),出目:queue.map(i=>s.live.includes(i)?d.x[i]:0),能力:d.cap})
      for(let k=0,again=false;k<queue.length;k++) {
        const i=queue[k], live=s.live.includes(i)
        const x=!live?0:again?die(s.faces[i]):d.x[i]
        p+=x
        const h={i,p,again,hit:true,real:0,total:0}
        emit('打',{打:i+1,出目:x,P:p,復帰:!live,再使用:again})
        again=false
        actor.hits.push(h)
        if(e?.live.length) {
          const ev=draw(e,false)
          result.clashes++
          h.hit=ev.p<p
          if(h.hit) lose(e,s)
          emit('回避判定',{打:i+1,P:p,出目:ev.x,回避:ev.p,残:e.live.length})
          emit('衝突結果',{勝者:h.hit?actor.id:t.id})
          effects?.clash?.({winner:h.hit?actor:t,loser:h.hit?t:actor,emit})
          if(!e.live.length) decide(s,e)
        }
        if(h.hit) {
          landed=true
          const fissure=t.fissure
          emit('的中',{打:i+1,P:p,A:s.flat,与:sum(out),被:sum(t.inc),軽減:t.r})
          h.real=apply(t,damage(p,s.flat,out,t.inc,t.r),'normal')
          h.total=h.real+(fissure?apply(t,fissure,'crack'):0)
          emit('的中時',{打:i+1})
          const [real,repeat]=trigger(s,t,i,fissure)
          h.total+=real
          h.left=t.barrier
          again=repeat
          effects?.hit?.({actor,target:t,index:i+1,emit})
        }
        prick(actor)
        if(down()) {
          actor.skipped+=queue.length-k-1
          emit('撃破',{未実行:queue.slice(k+1).map(i=>i+1)})
          break
        }
        if(again) queue.splice(k+1,0,i)
      }
      if(landed && d.cap && !down()) apply(t,d.cap,'bonus')
      if(e?.live.length) {
        e.owner.kept++
        decide(e,s)
      }
    }
    // 広域合算（c.sum）は衝突1回で負けた側が全損し、受けた側は勝っても攻撃しない。
    function clash(s,t,index) {
      const beaten=(x,enemy)=>{ do lose(x,enemy); while(c.sum && x.live.length) }
      emit('マッチ開始')
      while(true) {
        const l=draw(s), r=draw(t)
        const diff=l.p+s.m-r.p-t.m
        result.clashes++
        if(diff<=0) beaten(s,t)
        if(diff>=0) beaten(t,s)
        emit('衝突結果',{左:l.x,右:r.x,能力:[l.cap,r.cap],威力:[l.p+s.m,r.p+t.m],
          勝者:diff===0?'同値':diff>0?'A':'B',残:[s.live.length,t.live.length]})
        if(diff) effects?.clash?.({winner:diff>0?a:b,loser:diff>0?b:a,emit})
        for(const x of [s,t]) if(x.role==='attack') prick(x.owner)
        if(!down() && s.live.length && t.live.length) continue
        emit('マッチ終了')
        if(t.role==='guard') protect(t,r.p)
        // 自傷で倒れた側は、残りのダイスにかかわらず敗北。
        const stand=x=>down()?x.owner.hp>0:x.live.length>0
        if(stand(s)===stand(t)) return decide()
        const [w,loser,dw,dl]=stand(s)?[s,t,l,r]:[t,s,r,l]
        decide(w,loser)
        const quiet=x=>c.sum && x===t
        if(w.role==='attack' && !quiet(w)) {
          if(down()) {
            w.owner.skipped+=order(w).length
            emit('撃破',{未実行:order(w).map(i=>i+1)})
          } else strike(w,loser.owner,dw,null,w.curb&&loser.role==='attack'&&!loser.hard.length?[...w.out,-50]:w.out)
        }
        if(loser.back.length && !quiet(loser) && !down()) {
          // 敗者の強硬には、Bの待機の回避と再回避だけが反応する。待機の防御は残る。
          emit('強硬攻撃',{側:loser.owner.id})
          loser.live=[]
          const e=w.owner===b?respond(index,true):null
          strike(loser,w.owner,dl,e)
          finish(e)
        }
        return
      }
    }
    function protect(t,n) {
      t.owner.barrier+=n
      t.owner.gain+=n
      emit('防御',{獲得:n,残壁:t.owner.barrier})
    }
    function finish(t) {
      if(!t) return
      if(t!==evade) settle(t)
      if(t.role==='evade') evade=t.live.length?t:null
    }
    // 再回避を優先し、なければ待機から1枠を出す。
    function respond(index,evadeOnly=false) {
      if(evade) {
        emit('再回避',{面数:evade.live.map(i=>evade.faces[i])})
        return evade
      }
      const i=wait.findIndex(w=>w.from<=index && (!evadeOnly || w.role==='evade'))
      if(i<0) return null
      const [w]=wait.splice(i,1)
      emit('待機発動',{枠:w.slot})
      return prepare(b,w.skill,w.role)
    }
    const wait=[...(c.wait??[])].sort((x,y)=>y.speed-x.speed||x.slot-y.slot)
    let evade=null
    const actions=[{skill:c.a},...(c.follow??[])]
    for(const [index,action] of actions.entries()) {
      if(a.hp<=0 || b.hp<=0) break
      emit('対決',{番号:index+1})
      const s=prepare(a,action.skill,'attack')
      const t=index===0 && c.mode!=='free'?prepare(b,c.b,c.mode):action.skip?null:respond(index)
      if(!t || t.role==='evade') strike(s,b,draw(s),t)
      else clash(s,t,index)
      settle(s)
      finish(t)
    }
    if(c.follow || c.round) {
      if(c.end && b.hp>0) apply(b,c.end,'extra')
      for(const owner of [a,b]){
        owner.expired=owner.barrier
        owner.barrier=0
      }
      result.released=wait.length
      emit('ラウンド終了',{予約解放:wait.length,消滅:[a.expired,b.expired]})
    }
    return result
  }
  function fixed(c,values) {
    let k=0
    const r=play(c,f=>{
      const v=values[k++]
      if(!Number.isInteger(v)||v<1||v>f) throw Error(k+'個目は1〜'+f+'を指定してください')
      return v
    })
    if(k!==values.length) throw Error('出目が'+(values.length-k)+'個余っています')
    return r
  }
  function random(seed) {
    let x=seed>>>0
    return f=>{
      x=(x+0x6D2B79F5)>>>0
      let z=Math.imul(x^(x>>>15),1|x)
      z^=z+Math.imul(z^(z>>>7),61|z)
      return 1+Math.floor(((z^(z>>>14))>>>0)/4294967296*f)
    }
  }
  function replay(c,seed) {
    const rng=random(seed), values=[]
    const result=play(c,f=>{
      const v=rng(f)
      values.push(v)
      return v
    })
    return {result,values}
  }
  const keys=['win','loss','reward','gain','absorbed','expired','breaks','real','raw',...Object.keys(labels),...Object.values(states),'over','skipped','kept','avoids','eligible','stopped','barrier','uses','spent']
  function aggregate(run) {
    const res={a:{hits:[]},b:{hits:[]},draw:0,clashes:0,cases:0}
    run((r,p)=>{
      res.cases++
      res.draw+=r.draw*p
      res.clashes+=r.clashes*p
      for(const k of ['a','b']) {
        const t=res[k], s=r[k]
        for(const key of keys) t[key]=(t[key]??0)+p*s[key]
        t.ko=(t.ko??0)+(s.hp<=0?p:0)
        for(const h of s.hits) {
          const z=t.hits[h.i]??={reach:0,hit:0,hp:0,all:0,again:0}
          if(h.again) {
            z.again+=p
            continue
          }
          z.reach+=p
          if(h.hit) z.hit+=p
          if(h.real) z.hp+=p
          if(h.total) z.all+=p
        }
      }
    })
    return res
  }
  function sample(c,n=10000,seed=42) {
    const rng=random(seed)
    return aggregate(add=>{
      for(let i=0;i<n;i++) add(play(c,rng,null,false),1/n)
    })
  }
  function exact(c) {
    // 出目が未指定の最初の箇所で枝分かれし、確定した経路だけ集計。
    const next={}, path=[]
    let nodes=0
    return aggregate(add=>{
      function visit(p) {
        if(++nodes>150000) throw Error('列挙が大きいため反復試行を選んでください')
        let i=0
        try {
          add(play(c,f=>{
            if(f===1) return 1
            if(i===path.length) { next.faces=f; throw next }
            return path[i++]
          },null,false),p)
        } catch(err) {
          if(err!==next) throw err
          const f=next.faces
          for(let j=1;j<=f;j++){
            path.push(j)
            visit(p/f)
            path.pop()
          }
        }
      }
      visit(1)
    })
  }
  return {play,fixed,exact,sample,replay,random,fear,damage,states}
})()
globalThis.BattleSim=BattleSim
