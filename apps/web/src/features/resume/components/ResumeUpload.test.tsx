import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithData } from '../../profile/test/render';
import { rejectUpload, server } from '../../profile/test/server';
import { ResumeUpload } from './ResumeUpload';

describe('ResumeUpload', () => {
  it('shows the hint and, under the button, why a file was refused', async () => {
    server.use(rejectUpload);
    const user = userEvent.setup({ applyAccept: false });
    renderWithData(<ResumeUpload fileName={null} />);
    expect(screen.getByText(/Up to 5 MB/)).toBeInTheDocument();

    await user.upload(
      screen.getByLabelText('Upload a PDF or Word file'),
      new File(['hi'], 'notes.txt', { type: 'text/plain' }),
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Upload a PDF or Word (.docx) file');
    // Outside a file row the messages stack below the button, not on a line of their own.
    expect(alert.parentElement).not.toHaveClass('basis-full');
  });
});
