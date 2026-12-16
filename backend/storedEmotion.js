/**
 * ファイル概要: データベースで確認済みの感情分類を安全に読み取る。
 */
// Legacy input can use text inference. Published person records without a review stay unclassified.
export function storedEmotionReview(memo){
 return memo?.emotionAnalysis ?? memo?.observedEmotionAnalysis ?? null;
}

export function storedEmotionId(memo,perspective=null){
 const analysis=storedEmotionReview(memo);
 if(!analysis){
  const publishedPerson=memo?.recordType==="people" && Object.hasOwn(memo,"emotionAnalysis");
  return publishedPerson ? "unknown" : null;
 }
 if(analysis.needsReview||analysis.outcome==='uncertain')return 'unknown';
 const owner=analysis.experiencer==='observed'?'subject':analysis.experiencer==='observer'?'observer':'unknown';
 if(perspective&&owner!==perspective)return 'unknown';
 if(analysis.outcome==='no-emotion')return 'neutral';
 return {positive:'positive',normal:'neutral',neutral:'neutral',ambivalent:'neutral',negative:'negative',unknown:'unknown'}[analysis.polarity]??'unknown';
}
