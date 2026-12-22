'use strict'
globalThis.BattleCompare=(()=>{
  const levels=[0,2,4,6,8]
  const factors={
    base:['基礎威力（A・差分）',[-2,-1,0,1,2]],
    dice:['ダイス面数（A・差分）',[-2,-1,0,1,2]],
    cap:['能力補正（A・①の面数に加算）',levels],
    m:['マッチ威力（A・差分）',[-2,-1,0,1,2]],
    fear:['戦慄（A）',[0,1,2,3,4,5,6,7,8,9]],
    r:['固定軽減（B）',[0,1,2,3,4]],
    fissure:['亀裂（B）',[0,1,2,3,5]],
    thorn:['荊棘（A）',[0,2,4,6,8]],
    tangle:['荊棘重絡（A・荊棘がある条件で比較）',[0,1,2,3,4,5]],
    out:['与ダメージ（A・追加％）',[-50,-25,0,25,50]],
    inc:['被ダメージ（B・追加％）',[-50,-25,0,25,50]],
    gap:['能力差（同じ攻撃技）',levels]
  }
  function conditions(c,key){
    const rows=[]
    for(const x of factors[key][1]){
      const a={...c.a},b={...c.b},mode=c.mode
      if(key==='gap'){
        for(const y of levels) rows.push({x,y,c:{a:{...a,cap:x},b:{...a,cap:y},mode:'attack'}})
        continue
      }
      if(key==='r'||key==='fissure') b[key]=x
      else if(key==='inc') b.inc=[...(b.inc??[]),x]
      else if(key==='out') a.out=[...(a.out??[]),x]
      else if(['cap','fear','thorn','tangle'].includes(key)) a[key]=x
      else a[key]=(a[key]??0)+x
      rows.push({x,c:{a,b,mode}})
    }
    return rows
  }
  return {conditions,factors,levels}
})()
