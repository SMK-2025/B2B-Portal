import {describe,it,expect} from 'vitest';import {portalOriginError} from './bootstrap';
describe('origin isolation and accurate operations reporting',()=>{
 it('blocks unapproved origins with 403, not a false server error, while allowing only the configured origin',()=>{
  const allowed=['https://allowed.example'];expect(portalOriginError(allowed,'https://unknown.example')?.getStatus()).toBe(403);
  expect(portalOriginError(allowed,'https://allowed.example')).toBeNull();expect(portalOriginError(allowed,'https://allowed.example/')).toBeNull();
  expect(portalOriginError(allowed,undefined)).toBeNull();expect(portalOriginError(allowed,'https://allowed.example.evil.test')?.getStatus()).toBe(403);
 });
});
