export const presentationCourse='3e8b503b-0718-4569-a051-b112506c0001';
export const reportPreviewRequested=()=>new URLSearchParams(location.search).get('reportPreview')==='1';
export function studentReportPath(course:string,days:number|'all',preview=false){
 return '/courses/'+encodeURIComponent(course)+(preview?'/report-preview?days=':'/my-progress?examScope=important&days=')+days;
}
export function studentReportHref(course:string,preview=false){
 return '/progress?course='+encodeURIComponent(course)+(preview?'&reportPreview=1':'');
}
