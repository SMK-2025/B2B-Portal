import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {citySelectionMonthly} from "../src/app/lib/member-contribution.ts";
test("city pricing is fixed per city for one through nine and 149 euros nationwide from ten",()=>{
 for(const [count,cents] of [[1,990],[2,1980],[5,4950],[9,8910],[10,14900],[11,14900],[50,14900]])assert.equal(citySelectionMonthly(count),cents);
});
test("membership pricing has no editable amount or voluntary payment control",()=>{
 const source=readFileSync(new URL("../src/app/components/member-contribution-field.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(source,/<input|onChange=|Freiwilliger Mehrbeitrag/);
 const registration=readFileSync(new URL("../src/app/components/network-participation-request.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(registration,/readContributionSelection|saveContributionSelection|contributionTotals/);
});
