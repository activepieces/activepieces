import { PropertyType } from '@activepieces/pieces-framework';
import { workable, workableCustomApiCall } from '../src/index';
import { AUTH } from './helpers';

const forms = [
  ...Object.values(workable.actions()).filter((action) => action.audience !== 'ai' && action.name !== 'custom_api_call'),
  ...Object.values(workable.triggers()),
];

describe('step forms', () => {
  it('only groups existing props, each of them once', () => {
    for (const form of forms) {
      const grouped = (form.propertyGroups ?? []).flatMap((group) => group.props);
      expect(new Set(grouped).size, form.name).toBe(grouped.length);
      for (const name of grouped) {
        expect(Object.keys(form.props), `${form.name}.${name}`).toContain(name);
      }
    }
  });

  it('keeps every half-width prop inside a section', () => {
    for (const form of forms) {
      const sectioned = (form.propertyGroups ?? []).filter((group) => group.display === 'section').flatMap((group) => group.props);
      for (const [name, prop] of Object.entries(form.props)) {
        if (prop.width === 'half') {
          expect(sectioned, `${form.name}.${name}`).toContain(name);
        }
      }
    }
  });

  it('keeps every description at 70 characters or fewer', () => {
    for (const form of forms) {
      for (const [name, prop] of Object.entries(form.props)) {
        if (prop.type !== PropertyType.MARKDOWN) {
          expect((prop.description ?? '').length, `${form.name}.${name}`).toBeLessThanOrEqual(70);
        }
      }
    }
  });

  it('does not pre-fill a host in the Custom API Call URL', async () => {
    const url = workableCustomApiCall.props['url'];
    expect(url.type).toBe(PropertyType.DYNAMIC);
    const fields: Record<string, { defaultValue?: unknown }> = await Reflect.apply(Reflect.get(url, 'props'), url, [{ auth: AUTH }, {}]);
    expect(fields['url'].defaultValue).toBe('');
  });
});
