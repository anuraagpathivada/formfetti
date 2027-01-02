// Statically load all "local" components that aren't yet in the npm package
// Formfetti hybrid fields: each renders Pega's own SDK component or a
// shadcn-styled control, depending on the library chosen per field in the studio.
import { Checkbox, CurrencyField, DateField, DecimalField, Dropdown, EmailField, IntegerField, PercentageField, PhoneField, RadioButtons, TextArea, TextInput, TimeField, URLField } from './src/studio/fields';
import { isStudioTemplateName, templateComponent } from './src/studio/StudioTemplate';
import StudioForm from './src/studio/StudioForm';
import StudioTodo from './src/studio/StudioTodo';
import { AssignmentCard, MultiStep } from './src/studio/StudioAssignment';
import { explained } from './src/studio/ExplainField';

/* import end - DO NOT REMOVE */

// localSdkComponentMap is the JSON object where we'll store the components that are
// found locally. If not found here, we'll look in the Pega-provided component map

// "Explain fields" (ExplainField.tsx): each field gets a Why? button while it is on; off, the field is drawn as it is.
const components = {
  TextInput: explained(TextInput),
  TextArea: explained(TextArea),
  Dropdown: explained(Dropdown),
  Checkbox: explained(Checkbox),
  Date: explained(DateField),
  RadioButtons: explained(RadioButtons),
  Integer: explained(IntegerField),
  Decimal: explained(DecimalField),
  Currency: explained(CurrencyField),
  Percentage: explained(PercentageField),
  Email: explained(EmailField),
  URL: explained(URLField),
  Time: explained(TimeField),
  Phone: explained(PhoneField),
  // Form views drawn with the run design's layout when it holds every field of the view (else Pega's DefaultForm).
  DefaultForm: StudioForm,
  // Pega's to-do rows (next work after an assignment): the whole row opens the item, the button has a name.
  Todo: StudioTodo,
  // Pega's "Fill with sample data" (fillFormWithAI), which the SDK's Assignment drops (pilot P-11).
  AssignmentCard,
  MultiStep,
  /* map end - DO NOT REMOVE */
};

// View templates published from Formfetti (<Org>_<Library>_<Name>) are not compiled into the SDK:
// any such name the SDK asks for renders the studio design published under that name through StudioTemplate.
const localSdkComponentMap = new Proxy(components, {
  get(target, name) {
    if (typeof name === 'string' && !Object.prototype.hasOwnProperty.call(target, name) && isStudioTemplateName(name)) return templateComponent(name);
    return target[name];
  }
});

export default localSdkComponentMap;
