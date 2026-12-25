import { computado, formatar, lerNumero, paraCampo } from './numeros';

test.each([["2,5",2.5],["1.250,5",1250.5],["2.5",2.5],["-3",-3],[" 80 ",80]])("lê %s",(t,v)=>expect(lerNumero(t)).toBe(v));
test.each(["","abc","1,2,3","1.250","2,5 m"])("recusa %s",t=>expect(lerNumero(t)).toBeNull());
test("formata",()=>expect(formatar(1250.456,2)).toBe("1.250,46"));

test.each([["1,250",1.25],["-1.234.567,8",-1234567.8],["1250",1250]])("lê %s",(t,v)=>expect(lerNumero(t)).toBe(v));
test.each(["12.50,5","1250.000,5","0.250,5","1.250.000",".5","5,","1e3","9".repeat(400)])("recusa %s",t=>expect(lerNumero(t)).toBeNull());
test.each([[5,2,"5,00"],[1234567.5,0,"1.234.568"],[-0.001,2,"0,00"]])("formata %s com %s casas",(v,c,t)=>expect(formatar(v,c)).toBe(t));

test.each([["0.125",0.125],["-0.125",-0.125]])("lê %s",(t,v)=>expect(lerNumero(t)).toBe(v));
test.each(["00.125","10.125"])("recusa %s",t=>expect(lerNumero(t)).toBeNull());
test.each([
  [1250,"1250"],[1.25,"1,25"],[1.125,"1,125"],[0.125,"0,125"],[-3,"-3"],[1e-7,"0,0000001"],
  [-1.5e-7,"-0,00000015"],[0.1+0.2,"0,30000000000000004"],[1e21,"1000000000000000000000"],[0,"0"],
])("paraCampo(%s) = %s",(v,t)=>{
  expect(paraCampo(v)).toBe(t);
  expect(lerNumero(t)).toBe(v);
});
test.each([Number.MAX_VALUE,-Number.MAX_VALUE,Number.MIN_VALUE,-1.2345e-10,1.2345e25,123456.789])("ida e volta de %s",v=>expect(lerNumero(paraCampo(v))).toBe(v));

test.each([
  [24.82026703183841,"24,8203"],[2.7654331234,"2,76543"],[4,"4"],[0.92,"0,92"],[0,"0"],[1234567.89,"1.234.568"],[-0.4358898944,"(-0,43589)"],
  [100,"100"],[0.000012345678,"0,0000123457"],
])("computado(%s) = %s",(v,t)=>expect(computado(v)).toBe(t));
