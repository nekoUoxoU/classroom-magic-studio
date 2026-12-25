import test from 'node:test';
import assert from 'node:assert/strict';
import { formatNumber, numberText, parseNumber, stepNumber, type NumericFormat } from './numericInput';

const METRES: NumericFormat = { min: -4, max: 4, decimals: 2, unit: ' m' };
const CM: NumericFormat = { min: -0.5, max: 0.5, decimals: 1, factor: 100, unit: ' cm', signed: true };
const TURN: NumericFormat = { min: 0, max: 359, decimals: 0, unit: '°', wrap: true };
const HALF_TURN: NumericFormat = { min: -180, max: 180, decimals: 0, unit: '°', wrap: true };

test('formatNumber shows unit, sign and converted value', () => {
  assert.equal(formatNumber(1.234, METRES), '1.23 m');
  assert.equal(formatNumber(0.015, CM), '+1.5 cm');
  assert.equal(formatNumber(-0.02, CM), '-2.0 cm');
  assert.equal(formatNumber(-0.0001, CM), '+0.0 cm');
  assert.equal(numberText(0.015, CM), '1.5');
});

test('parseNumber reads typed values in the shown unit', () => {
  assert.equal(parseNumber('1.25', METRES), 1.25);
  assert.equal(parseNumber(' -3.456 m', METRES), -3.46);
  assert.equal(parseNumber('１．５cm', CM), 0.015);
  assert.equal(parseNumber('−2', CM), -0.02);
  assert.equal(parseNumber('ー２', CM), -0.02);
  assert.equal(parseNumber('.5', METRES), 0.5);
});

test('parseNumber keeps values in range and rejects what is not a number', () => {
  assert.equal(parseNumber('99', METRES), 4);
  assert.equal(parseNumber('-99', CM), -0.5);
  for (const bad of ['', '-', 'abc', '1.2.3', '1-2', '1,5']) assert.equal(parseNumber(bad, METRES), null);
});

test('angles go round instead of stopping', () => {
  assert.equal(parseNumber('-90', TURN), 270);
  assert.equal(parseNumber('450', TURN), 90);
  assert.equal(stepNumber(359, 1, TURN), 0);
  assert.equal(stepNumber(0, -1, TURN), 359);
  assert.equal(parseNumber('270', HALF_TURN), -90);
  assert.equal(parseNumber('180', HALF_TURN), 180);
  assert.equal(stepNumber(180, 1, HALF_TURN), -179);
});

test('stepNumber adds up without floating point leftovers and stops at the ends', () => {
  let v = 0;
  for (let i = 0; i < 7; i++) v = stepNumber(v, 0.001, CM);
  assert.equal(v, 0.007);
  assert.equal(stepNumber(3.99, 0.02, METRES), 4);
  assert.equal(stepNumber(0.7234, 0.02, METRES), 0.74);
});
