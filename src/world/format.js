/* Compacte, diff-vriendelijke serialisatie van districtbestanden: kop + één object per regel. */
export function formatDistrictJSON(data){
  const {objects=[],...head}=data;
  return JSON.stringify(head,null,1).replace(/\n}$/,'')+',\n "objects": [\n'+objects.map(o=>'  '+JSON.stringify(o)).join(',\n')+'\n ]\n}\n';
}
