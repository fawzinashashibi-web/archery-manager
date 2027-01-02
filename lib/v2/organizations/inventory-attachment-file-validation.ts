const signatures:Record<string,{extensions:string[];matches:(bytes:Uint8Array)=>boolean}>={
 "application/pdf":{extensions:["pdf"],matches:b=>ascii(b,0,"%PDF-")},
 "image/jpeg":{extensions:["jpg","jpeg"],matches:b=>b.length>=3&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff},
 "image/png":{extensions:["png"],matches:b=>b.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)},
 "image/webp":{extensions:["webp"],matches:b=>b.length>=12&&ascii(b,0,"RIFF")&&ascii(b,8,"WEBP")},
 "application/msword":{extensions:["doc"],matches:ole},
 "application/vnd.ms-excel":{extensions:["xls"],matches:ole},
 "application/vnd.openxmlformats-officedocument.wordprocessingml.document":{extensions:["docx"],matches:zip},
 "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":{extensions:["xlsx"],matches:zip},
 "application/vnd.oasis.opendocument.text":{extensions:["odt"],matches:zip},
 "application/vnd.oasis.opendocument.spreadsheet":{extensions:["ods"],matches:zip},
};
function ascii(bytes:Uint8Array,offset:number,value:string){return [...value].every((char,index)=>bytes[offset+index]===char.charCodeAt(0))}
function zip(bytes:Uint8Array){return bytes.length>=4&&bytes[0]===0x50&&bytes[1]===0x4b&&[0x03,0x05,0x07].includes(bytes[2])&&[0x04,0x06,0x08].includes(bytes[3])}
function ole(bytes:Uint8Array){return bytes.length>=8&&[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((v,i)=>bytes[i]===v)}
export function isValidOrganizationInventoryAttachmentFile(file:{filename:string;contentType:string;byteSize:number;bytes:Uint8Array}):boolean{
 const rule=signatures[file.contentType];if(!rule||!Number.isInteger(file.byteSize)||file.byteSize<1||file.byteSize>20*1024*1024||file.byteSize!==file.bytes.byteLength)return false;
 const extension=file.filename.trim().split(".").pop()?.toLowerCase();return !!extension&&rule.extensions.includes(extension)&&rule.matches(file.bytes);
}
