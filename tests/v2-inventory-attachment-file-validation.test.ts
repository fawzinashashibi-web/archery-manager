import assert from "node:assert/strict";import test from "node:test";
import {isValidOrganizationInventoryAttachmentFile as valid} from "../lib/v2/organizations/inventory-attachment-file-validation";
const file=(filename:string,contentType:string,bytes:number[])=>({filename,contentType,byteSize:bytes.length,bytes:new Uint8Array(bytes)});
test("accepts files whose extension, MIME type and signature agree",()=>{
 assert.equal(valid(file("notice.pdf","application/pdf",[37,80,68,70,45,49])),true);
 assert.equal(valid(file("photo.JPG","image/jpeg",[255,216,255,224])),true);
 assert.equal(valid(file("photo.png","image/png",[137,80,78,71,13,10,26,10])),true);
 assert.equal(valid(file("photo.webp","image/webp",[82,73,70,70,0,0,0,0,87,69,66,80])),true);
 assert.equal(valid(file("document.docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document",[80,75,3,4])),true);
 assert.equal(valid(file("table.xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",[80,75,3,4])),true);
 assert.equal(valid(file("document.odt","application/vnd.oasis.opendocument.text",[80,75,3,4])),true);
 assert.equal(valid(file("table.ods","application/vnd.oasis.opendocument.spreadsheet",[80,75,3,4])),true);
 assert.equal(valid(file("document.doc","application/msword",[208,207,17,224,161,177,26,225])),true);
 assert.equal(valid(file("table.xls","application/vnd.ms-excel",[208,207,17,224,161,177,26,225])),true);
});
test("rejects MIME spoofing, mismatched extensions and unknown formats",()=>{
 assert.equal(valid(file("photo.png","image/png",[60,104,116,109,108,62])),false);
 assert.equal(valid(file("photo.pdf","image/png",[137,80,78,71,13,10,26,10])),false);
 assert.equal(valid(file("script.svg","image/png",[137,80,78,71,13,10,26,10])),false);
 assert.equal(valid(file("archive.zip","application/pdf",[37,80,68,70,45])),false);
});
test("rejects inconsistent sizes and empty or oversized payloads",()=>{
 assert.equal(valid({filename:"x.pdf",contentType:"application/pdf",byteSize:9,bytes:new Uint8Array([37,80,68,70,45])}),false);
 assert.equal(valid(file("x.pdf","application/pdf",[])),false);
 assert.equal(valid({filename:"x.pdf",contentType:"application/pdf",byteSize:20*1024*1024+1,bytes:new Uint8Array([37,80,68,70,45])}),false);
});
