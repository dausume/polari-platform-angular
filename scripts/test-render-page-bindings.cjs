// Small regression test of the actual TS methods, without booting the whole app.
const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
const assert=require('node:assert/strict');const ts=require('typescript');
const root=path.join(__dirname,'../src/app/components/dashboard/generic');
function load(file,stubImports=false){
 const result=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,experimentalDecorators:true}});
 assert.equal((result.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
 const context={exports:{},require:()=>{assert.ok(stubImports);return new Proxy({},{get:()=>()=>()=>{}});}};
 vm.runInNewContext(result.outputText,context,{filename:file});return context.exports;
}
const {actionRefusal}=load('class-rows-action.ts');
assert.equal(actionRefusal({success:true,displaySummary:{status:'completed',finalReturnValue:{ok:false,error:'No recording worker'}}}),'No recording worker');
assert.equal(actionRefusal({success:true,displaySummary:{finalReturnValue:{ok:false,reason:'Source is missing'}}}),'Source is missing');
assert.equal(actionRefusal({success:true,displaySummary:{finalReturnValue:{ok:true}}}),'');
assert.equal(actionRefusal({success:false,error:'Denied'}),'Denied');
const {ClassRowsTableComponent}=load('class-rows-table.component.ts',true);
let reloads=0;const table={loading:false,error:'old',ngOnInit(){reloads++;}};
const change=(key,a,b,first=false)=>ClassRowsTableComponent.prototype.ngOnChanges.call(table,{[key]:{previousValue:a,currentValue:b,firstChange:first}});
for(const key of ['refreshKey','filterValue','filterField','className','dataPath'])change(key,'old','new');
assert.equal(reloads,5);assert.equal(table.loading,true);assert.equal(table.error,null);
change('refreshKey','same','same');change('refreshKey','',1,true);change('selectedValue','a','b');
assert.equal(reloads,5);
console.log('PASS: engine refusals, CRUDE refresh and scope changes');
