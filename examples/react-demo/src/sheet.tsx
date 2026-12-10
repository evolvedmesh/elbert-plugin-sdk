/** A page shown in a sheet (`elbert.ui.sheet({ page: 'note' })`): it closes with what was written. */
import { usePage } from '@evolvedmesh/elbert-react';
import { Button, Column, Row, Text, TextField } from '@evolvedmesh/elbert-react/components';
import { useState } from 'react';

export function NoteSheet() {
  const page = usePage();
  const [text, setText] = useState('');
  return (
    <Column gap={16} padding={24}>
      <Text role="titleLarge">A new note</Text>
      <TextField label="Note" value={text} autofocus onChange={setText} onSubmit={(v) => page.dismiss(v)} />
      <Row gap={8} justify="end">
        <Button label="Cancel" variant="text" onPress={() => page.dismiss()} />
        <Button label="Save" icon="check" disabled={!text.trim()} onPress={() => page.dismiss(text.trim())} />
      </Row>
    </Column>
  );
}
