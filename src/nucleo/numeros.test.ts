import { formatar, lerNumero } from './numeros';

test.each([["2,5",2.5],["1.250,5",1250.5],["2.5",2.5],["-3",-3],[" 80 ",80]])("lê %s",(t,v)=>expect(lerNumero(t)).toBe(v));
test.each(["","abc","1,2,3","1.250","2,5 m"])("recusa %s",t=>expect(lerNumero(t)).toBeNull());
test("formata",()=>expect(formatar(1250.456,2)).toBe("1.250,46"));

test.each([["1,250",1.25],["-1.234.567,8",-1234567.8],["1250",1250]])("lê %s",(t,v)=>expect(lerNumero(t)).toBe(v));
test.each(["12.50,5","1250.000,5","0.250,5","1.250.000",".5","5,","1e3","9".repeat(400)])("recusa %s",t=>expect(lerNumero(t)).toBeNull());
test.each([[5,2,"5,00"],[1234567.5,0,"1.234.568"],[-0.001,2,"0,00"]])("formata %s com %s casas",(v,c,t)=>expect(formatar(v,c)).toBe(t));
