import { LinkButton, Card, InlineNotice, PageHeader } from '../components/ui'

function Defs({ entries }: { entries: Array<[string, string]> }) {
  return (
    <dl className="guide-defs">
      {entries.map(([term, description]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{description}</dd>
        </div>
      ))}
    </dl>
  )
}

export function PortfolioPlannerGuidePage() {
  return (
    <>
      <PageHeader
        title="Hướng dẫn Kế hoạch danh mục"
        subtitle="Cách thiết lập kế hoạch và đọc ý nghĩa của từng kết quả."
        actions={
          <LinkButton to="/tools/portfolio-planner" variant="soft">
            Quay lại kế hoạch
          </LinkButton>
        }
      />

      <div className="planner-stack">
        <Card title="1. Công cụ này dùng để làm gì?">
          <p>
            Kế hoạch danh mục giúp bạn trả lời một câu hỏi: với tài sản hiện tại, mức góp
            hằng tháng và giả định lợi nhuận như hiện nay, bạn có thể đạt mục tiêu tài sản
            ròng vào ngày đã chọn hay không, và nên phân bổ danh mục ra sao để tăng khả năng
            đó.
          </p>
          <ul className="guide-list">
            <li>
              Chụp lại bản sao tài sản và nợ tại thời điểm tạo kế hoạch, gọi là mốc cơ sở.
            </li>
            <li>
              Mô phỏng tài sản ròng theo từng tháng đến ngày mục tiêu bằng các giả định bạn
              nhập.
            </li>
            <li>
              So sánh tỷ trọng hiện tại với tỷ trọng mục tiêu, gợi ý phân bổ và các hành động
              mua, bán, giữ.
            </li>
            <li>
              Chạy mô phỏng Monte Carlo, đo rủi ro và backtest lịch sử để thấy kế hoạch có hợp lý
              không.
            </li>
          </ul>
          <InlineNotice tone="info">
            Công cụ chỉ tính trên bản sao dữ liệu. Nó không tạo giao dịch, không đặt lệnh và
            không thay đổi tài sản hay nợ thật của bạn.
          </InlineNotice>
        </Card>

        <Card title="2. Quy trình thiết lập" subtitle="Sáu bước, theo đúng thứ tự các tab">
          <ol className="guide-steps">
            <li>
              <strong>Tạo kế hoạch.</strong> Nhập tên, tài sản ròng mục tiêu, ngày mục tiêu và
              khoản góp hằng tháng. Bạn có thể chọn một gói tham chiếu có sẵn cho thị trường
              Việt Nam rồi chỉnh lại sau.
            </li>
            <li>
              <strong>Thiết lập.</strong> Chọn loại mục tiêu danh nghĩa hay thực, lạm phát,
              khoản góp và thời điểm góp, hồ sơ rủi ro, rồi phân loại theo nhóm tài sản trong
              mốc cơ sở: nhóm nào có thể đầu tư và mức thanh khoản của cả nhóm.
            </li>
            <li>
              <strong>Phân bổ.</strong> Chọn chế độ tự động để hệ thống tối ưu tỷ trọng, hoặc
              thủ công để tự nhập tỷ trọng từng nhóm. Nhập giả định lợi nhuận kỳ vọng, độ biến
              động, tương quan và lợi nhuận theo kịch bản Tăng, Cơ sở, Giảm. Lưu kịch bản.
            </li>
            <li>
              <strong>Nâng cao.</strong> Chạy mô phỏng Monte Carlo, xem đóng góp rủi ro, gợi ý
              phân bổ theo mã cổ phiếu và backtest lịch sử bằng dữ liệu năm do bạn nhập.
            </li>
            <li>
              <strong>Kế hoạch hành động.</strong> Chọn cách tái cân bằng: ngay lập tức, chia
              đều trong nhiều tháng hay dùng khoản góp mới. Xem từng nhóm cần mua, bán, giữ bao
              nhiêu và thuế bán ước tính.
            </li>
            <li>
              <strong>So sánh và xem kết quả.</strong> Lưu nhiều kịch bản để so sánh song song,
              rồi mở Kết quả mô phỏng để xem dự phóng, chênh lệch mục tiêu và giải thích chi tiết.
            </li>
          </ol>
        </Card>

        <Card title="3. Ý nghĩa các thông số đầu vào">
          <h3 className="guide-subhead">Mục tiêu</h3>
          <Defs
            entries={[
              [
                'Loại mục tiêu',
                'Danh nghĩa là số tiền bạn muốn có trên thực tế. Thực là số tiền đã quy đổi theo sức mua hôm nay; khi chọn Thực, hệ thống dùng lạm phát để quy đổi ra số tiền danh nghĩa cần đạt.',
              ],
              [
                'Tài sản ròng mục tiêu',
                'Tổng tài sản trừ tổng nợ mà bạn muốn đạt được, tính bằng VND.',
              ],
              ['Ngày mục tiêu', 'Mốc thời gian bạn muốn đạt mục tiêu. Mô phỏng chạy theo tháng đến ngày này.'],
              [
                'Tỷ lệ lạm phát',
                'Tỷ lệ tăng giá hằng năm, chỉ dùng khi mục tiêu là giá trị thực. Ví dụ 3% nghĩa là sức mua giảm 3% mỗi năm.',
              ],
              [
                'Khoản góp hằng tháng',
                'Tiền mới bạn đưa vào danh mục đầu tư mỗi tháng. Chuyển tiền giữa các tài sản của chính bạn không được tính là khoản góp.',
              ],
              [
                'Tốc độ tăng khoản góp',
                'Tỷ lệ tăng của khoản góp theo năm, dùng khi thu nhập của bạn tăng dần.',
              ],
              [
                'Thời điểm góp',
                'Góp đầu tháng nghĩa là tiền được đầu tư ngay từ đầu tháng; góp cuối tháng nghĩa là sau khi tháng đó kết thúc.',
              ],
            ]}
          />

          <h3 className="guide-subhead">Rủi ro</h3>
          <Defs
            entries={[
              [
                'Hồ sơ rủi ro',
                'Bảo thủ, Vừa hay Quyết liệt. Mỗi hồ sơ đặt sẵn các giới hạn bên dưới; bạn vẫn sửa được từng giá trị.',
              ],
              [
                'Độ biến động hằng năm mục tiêu',
                'Mức dao động hằng năm bạn chấp nhận cho danh mục. Độ biến động càng cao thì kết quả càng có thể lệch xa kỳ vọng.',
              ],
              [
                'Mức chịu sụt giảm tối đa',
                'Khoản lỗ tạm thời lớn nhất bạn sẵn sàng chịu trong một giai đoạn xấu.',
              ],
              [
                'Tỷ trọng thanh khoản tối thiểu',
                'Phần danh mục phải giữ ở tài sản dễ bán để dùng khi cần.',
              ],
              [
                'Tỷ trọng kém thanh khoản tối đa',
                'Giới hạn phần tài sản khó bán như bất động sản. Để trống nghĩa là không giới hạn.',
              ],
              [
                'Ưu tiên bảo toàn vốn',
                'Mức ưu tiên giữ vốn, dùng khi đánh giá và tối ưu phân bổ. Đây là ràng buộc lập kế hoạch, không phải bảo đảm.',
              ],
            ]}
          />

          <h3 className="guide-subhead">Mốc cơ sở</h3>
          <Defs
            entries={[
              [
                'Có thể đầu tư',
                'Đánh dấu theo nhóm tài sản. Mọi tài sản trong nhóm dùng chung lựa chọn; chỉ nhóm được đánh dấu mới tham gia vào danh mục được phân bổ và mô phỏng. Tài sản không đầu tư như nhà ở vẫn được tính vào tài sản ròng và giữ nguyên giá trị.',
              ],
              [
                'Thanh khoản',
                'Mức dễ bán của cả nhóm tài sản: cao, trung bình hay thấp. Giá trị này dùng cho các ràng buộc thanh khoản.',
              ],
              [
                'Làm mới mốc cơ sở',
                'Chụp lại tài sản và nợ thật tại thời điểm hiện tại. Kịch bản đã lưu vẫn giữ mốc cơ sở cũ để kết quả không bị thay đổi ngoài ý muốn.',
              ],
            ]}
          />

          <h3 className="guide-subhead">Giả định và phân bổ</h3>
          <Defs
            entries={[
              [
                'Lợi nhuận kỳ vọng',
                'Lợi nhuận hằng năm bạn giả định cho từng nhóm tài sản. Lợi nhuận kỳ vọng của cả danh mục là bình quân gia quyền theo tỷ trọng.',
              ],
              [
                'Độ biến động',
                'Độ lệch chuẩn hằng năm của lợi nhuận từng nhóm. Đây là thước đo mức dao động, không phải mức lỗ tối đa.',
              ],
              [
                'Tương quan',
                'Mức độ hai nhóm tăng giảm cùng nhau, từ -1 đến 1. Thiếu tương quan thì hệ thống không tính được độ biến động danh mục, đóng góp rủi ro hay mô phỏng Monte Carlo.',
              ],
              [
                'Lợi nhuận theo kịch bản',
                'Lợi nhuận giả định cho từng nhóm trong ba kịch bản Tăng, Cơ sở, Giảm. Ba kịch bản này tạo ra ba đường dự phóng.',
              ],
              [
                'Tỷ trọng mục tiêu',
                'Phần trăm danh mục đầu tư dành cho mỗi nhóm. Tổng tỷ trọng của các nhóm được bật phải bằng 100%.',
              ],
              [
                'Tỷ trọng tối thiểu và tối đa',
                'Giới hạn cho từng nhóm khi tối ưu tự động. Tỷ trọng tối thiểu của tất cả các nhóm không được vượt 100%.',
              ],
              [
                'Chế độ tự động',
                'Hệ thống tìm tỷ trọng giảm thiểu phương sai danh mục trong khi vẫn tôn trọng lợi nhuận cần thiết, giới hạn tỷ trọng và thanh khoản. Nếu không có phương án hợp lệ, hệ thống báo lý do thay vì tự bịa số.',
              ],
              [
                'Chế độ thủ công',
                'Bạn tự nhập tỷ trọng. Hệ thống kiểm tra tổng 100%, giới hạn và nhóm có tài sản đầu tư hay không.',
              ],
              [
                'Số lần',
                'Số đường mô phỏng ngẫu nhiên. Càng nhiều thì ước lượng xác suất càng ổn định nhưng chạy lâu hơn.',
              ],
              [
                'Giá trị khởi tạo',
                'Cùng một giá trị khởi tạo và cùng giả định sẽ cho cùng kết quả. Đổi giá trị này để kiểm tra kết quả có ổn định không.',
              ],
              [
                'Thuế bán',
                'Tỷ lệ thuế ước tính khi bán tài sản. Chỉ dùng cho cột thuế ước tính ở Kế hoạch hành động.',
              ],
            ]}
          />
        </Card>

        <Card title="4. Hệ thống tính toán như thế nào?">
          <Defs
            entries={[
              [
                'Dự phóng tất định',
                'Tài sản đầu tư tăng theo lợi nhuận giả định của từng tháng, cộng khoản góp đúng thời điểm đã chọn và giả định danh mục được tái cân bằng về tỷ trọng mục tiêu. Tài sản không đầu tư và nợ được giữ nguyên.',
              ],
              [
                'Ba kịch bản',
                'Mỗi kịch bản dùng bộ lợi nhuận riêng cho từng nhóm. Nhóm thiếu lợi nhuận sẽ được báo là thiếu dữ liệu thay vì cho một con số mặc định.',
              ],
              [
                'Mô phỏng Monte Carlo',
                'Lấy mẫu lợi nhuận tháng có tương quan theo giả định phân phối chuẩn, chạy nhiều đường, rồi đếm tỷ lệ đường đạt mục tiêu và tính các phân vị.',
              ],
              [
                'Backtest lịch sử',
                'Nhân các dòng lợi nhuận năm bạn tự nhập với tỷ trọng mục tiêu. Công cụ không tự tạo hay tải dữ liệu lịch sử.',
              ],
              [
                'Chi phí',
                'Mô hình chưa trừ phí giao dịch, trượt giá hay thuế trong dự phóng. Thuế chỉ xuất hiện dưới dạng ước tính ở Kế hoạch hành động.',
              ],
            ]}
          />
        </Card>

        <Card title="5. Ý nghĩa các kết quả">
          <h3 className="guide-subhead">Kết quả mô phỏng</h3>
          <Defs
            entries={[
              [
                'Tài sản ròng dự phóng tại ngày mục tiêu',
                'Giá trị tài sản ròng theo đường Cơ sở khi đến ngày mục tiêu.',
              ],
              [
                'Chênh lệch mục tiêu',
                'Chênh lệch giữa tài sản ròng dự phóng và mục tiêu. Số dương là vượt mục tiêu, số âm là còn thiếu.',
              ],
              [
                'Trạng thái mục tiêu',
                'Đạt khi dự phóng chạm mục tiêu; Chưa đạt khi còn thiếu; Chưa đầy đủ khi thiếu lợi nhuận hoặc giả định cần thiết.',
              ],
              [
                'Tổng khoản góp bên ngoài',
                'Toàn bộ tiền mới bạn đưa vào trong suốt thời gian mô phỏng, không tính chuyển tiền nội bộ.',
              ],
              [
                'Lợi nhuận yêu cầu hằng năm',
                'Tỷ lệ tăng hằng năm cần có để đạt mục tiêu với khoản góp hiện tại.',
              ],
              [
                'Lợi nhuận kỳ vọng hằng năm',
                'Tỷ lệ tăng hằng năm của danh mục theo giả định bạn nhập. Nếu thấp hơn mức cần thiết, kế hoạch khó đạt mục tiêu trừ khi tăng khoản góp hoặc đổi phân bổ.',
              ],
              [
                'Độ biến động danh mục',
                'Mức dao động hằng năm của cả danh mục, tính từ độ biến động từng nhóm và tương quan giữa chúng.',
              ],
              [
                'Nợ tại ngày mục tiêu',
                'Số nợ còn lại khi kết thúc mô phỏng. Công cụ giả định nợ không tự giảm ngoài các khoản bạn khai báo.',
              ],
              [
                'Giá trị tài sản không thể đầu tư tại ngày mục tiêu',
                'Phần tài sản không tham gia đầu tư, được giữ nguyên giá trị trong suốt mô phỏng.',
              ],
              [
                'Lợi nhuận đầu tư (Cơ sở)',
                'Giá trị danh mục cuối kỳ trừ vốn ban đầu và trừ tổng khoản góp. Đây là phần tiền do đầu tư sinh ra, không phải tiền bạn nạp thêm.',
              ],
            ]}
          />

          <h3 className="guide-subhead">Nâng cao</h3>
          <Defs
            entries={[
              [
                'Xác suất đạt mục tiêu',
                'Tỷ lệ các đường mô phỏng ngẫu nhiên đạt mục tiêu. Ví dụ 70% nghĩa là khoảng 7 trên 10 đường chạm mục tiêu.',
              ],
              [
                'Tài sản ròng dự phóng trung vị',
                'Giá trị ở giữa của tất cả các đường mô phỏng. Một nửa số đường kết thúc cao hơn, một nửa thấp hơn.',
              ],
              [
                'Khoảng phân vị 5% – 95%',
                'Khoảng kết quả chứa 90% số đường mô phỏng. Khoảng càng rộng thì mức bất định càng lớn.',
              ],
              [
                'Sụt giảm tối đa theo đường',
                'Mức giảm lớn nhất từ đỉnh xuống đáy trên một đường mô phỏng. Kết quả hiển thị mức trung bình, trung vị và đường xấu nhất để bạn thấy rủi ro tạm thời.',
              ],
              [
                'Đóng góp rủi ro',
                'Phần phương sai danh mục do từng nhóm tạo ra. Một nhóm có tỷ trọng nhỏ vẫn có thể đóng góp rủi ro lớn nếu độ biến động hoặc tương quan cao.',
              ],
              [
                'Gợi ý phân bổ theo mã cổ phiếu',
                'Chia giá trị mục tiêu của nhóm cổ phiếu theo tỷ trọng các mã đang nắm giữ. Đây là gợi ý phân bổ giá trị, không phải khuyến nghị mua bán từng mã.',
              ],
              [
                'Backtest lịch sử',
                'Giá trị cuối kỳ, tổng lợi nhuận, CAGR và năm tốt nhất, xấu nhất khi áp các dòng lợi nhuận năm bạn nhập lên tỷ trọng mục tiêu. Chuỗi dừng ở năm đầu tiên thiếu dữ liệu.',
              ],
            ]}
          />

          <h3 className="guide-subhead">Kế hoạch hành động</h3>
          <Defs
            entries={[
              [
                'Điều chỉnh',
                'Giá trị mục tiêu trừ giá trị hiện tại của mỗi nhóm. Số dương là cần mua thêm, số âm là cần bán bớt.',
              ],
              [
                'Hành động',
                'Mua, Bán hoặc Giữ, suy ra từ mức điều chỉnh của từng nhóm.',
              ],
              [
                'Chế độ tái cân bằng',
                'Ngay lập tức thực hiện toàn bộ điều chỉnh trong một lần. Chia đều trong nhiều tháng thực hiện dần theo từng tháng. Dùng khoản góp ưu tiên đưa tiền góp mới vào các nhóm còn thiếu trước khi phải bán.',
              ],
              [
                'Thuế ước tính',
                'Giá trị bán ước tính nhân với tỷ lệ thuế bán. Đây là con số tham khảo, không phải số thuế phải nộp thực tế.',
              ],
            ]}
          />
        </Card>

        <Card title="6. Lưu ý khi đọc kết quả">
          <ul className="guide-list">
            <li>
              Mọi con số đều là minh họa dựa trên giả định bạn nhập, không phải dự báo hay bảo
              đảm. Chất lượng giả định quyết định chất lượng kết quả.
            </li>
            <li>
              Dự phóng tất định chỉ cho một đường, nên không thể hiện xác suất. Muốn thấy mức
              bất định, hãy xem mô phỏng Monte Carlo và khoảng phân vị ở tab Nâng cao.
            </li>
            <li>
              Mô phỏng Monte Carlo giả định lợi nhuận tháng phân phối chuẩn và tương quan không
              đổi. Thị trường thật có thể có cú sốc lớn hơn mô hình.
            </li>
            <li>
              Không nên so sánh hai kịch bản dùng hai mốc cơ sở khác nhau hoặc bộ giả định
              khác nhau rồi kết luận kịch bản nào tốt hơn.
            </li>
            <li>
              Khi tài sản hay nợ thật thay đổi, hãy cập nhật ở trang Tài sản, Hoạt động rồi
              dùng Làm mới mốc cơ sở để mô phỏng theo số liệu mới.
            </li>
            <li>
              Công cụ không thay đổi bản ghi thật, không tạo giao dịch và không thay bạn ra
              quyết định đầu tư. Hãy sao lưu dữ liệu định kỳ.
            </li>
          </ul>
        </Card>
      </div>
    </>
  )
}
