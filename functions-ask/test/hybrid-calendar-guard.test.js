'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{unsupportedCalendarClaim,calendarClaims}=require('../hybrid-calendar-guard');
const statement=text=>({statements:[{text,support:[{source_id:'source',span:1}]}]});
const wire=text=>[{id:'source',spans:[{span:1,text}]}];
test('a day of week does not establish a numeric calendar date',()=>{
 a.ok(unsupportedCalendarClaim(statement('He died on 12 Rabi al Awwal, 11 AH.'),wire('He died on Monday.')));
 a.equal(unsupportedCalendarClaim(statement('He died on Monday.'),wire('He died on Monday.')),null);
});
test('a directly stated date is accepted across spelling and digit forms',()=>{
 a.equal(unsupportedCalendarClaim(statement('12 Ramzan, 11 Hijri'),wire('12 Ramadan, 11 A.H.')),null);
 a.deepEqual(calendarClaims('۱۲ رمضان'),['ramadan:12']);
 a.deepEqual(calendarClaims('१२ रमज़ान'),['ramadan:12']);
});
test('different months and incidental numerals are not date support',()=>{
 a.ok(unsupportedCalendarClaim(statement('12 Rabi al Awwal'),wire('12 Rabi al Thani')));
 a.ok(unsupportedCalendarClaim(statement('11 AH'),wire('There were 11 companions.')));
 a.equal(unsupportedCalendarClaim(statement('40 saal ki umr mein'),wire('He reached age forty.')),null);
});
