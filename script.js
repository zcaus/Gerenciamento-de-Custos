let products = [];
let allMps = {};
let suppliers = [];
let deParaMap = {};
let xmlData = [];
let unitConversionFactors = {};

// Variáveis de estado para paginação e filtros
let filteredProducts = [];
let filteredMps = [];
const itemsPerPage = 20;
let currentPageProducts = 1;
let currentPageMps = 1;

// =========================================================================
// ** IMPORTANTE: COLOQUE AQUI A URL DO SEU GOOGLE APPS SCRIPT **
// =========================================================================
const appscriptUrl = 'https://script.google.com/macros/s/AKfycbyF9Rx8wXVEkUmCY5sDOmsRlTlr2uWmiN5K5zfkS6dYT_Xp5yXcxw_oqeL6jaDF58qx/exec';

document.addEventListener('DOMContentLoaded', function() {
    setupEventListeners();
    connectToAppScript();
});

function setupEventListeners() {
    document.getElementById('productRefFilter').addEventListener('input', filterProducts);
    document.getElementById('mpRefFilter').addEventListener('input', filterMps);
    document.getElementById('supplierFilter').addEventListener('change', filterMps);

    document.getElementById('closeMpModalBtn').addEventListener('click', () => {
        document.getElementById('editMpModal').classList.add('hidden');
    });
    document.getElementById('saveMpCostBtn').addEventListener('click', saveMpCost);
    window.addEventListener('click', (event) => {
        const modal = document.getElementById('editMpModal');
        if (event.target === modal) {
            modal.classList.add('hidden');
        }
    });
    
    document.getElementById('closeProductModalBtn').addEventListener('click', () => {
        document.getElementById('editProductModal').classList.add('hidden');
    });
    document.getElementById('saveProductBtn').addEventListener('click', saveProductDetails);
    window.addEventListener('click', (event) => {
        const modal = document.getElementById('editProductModal');
        if (event.target === modal) {
            modal.classList.add('hidden');
        }
    });

    const uploadSection = document.getElementById('uploadSection');
    const fileInput = document.getElementById('xmlFile');

    uploadSection.addEventListener('click', () => fileInput.click());

    uploadSection.addEventListener('dragover', function(e) {
        e.preventDefault();
        uploadSection.classList.add('dragover');
    });

    uploadSection.addEventListener('dragleave', function(e) {
        e.preventDefault();
        uploadSection.classList.remove('dragover');
    });

    uploadSection.addEventListener('drop', function(e) {
        e.preventDefault();
        uploadSection.classList.remove('dragover');
        
        const files = e.dataTransfer.files;
        if (files.length > 0 && files[0].name.toLowerCase().endsWith('.xml')) {
            handleFileUpload(files[0]);
        }
    });

    fileInput.addEventListener('change', function(e) {
        if (e.target.files.length > 0) {
            handleFileUpload(e.target.files[0]);
        }
    });
    
    // Delegação de Eventos
    document.getElementById('productsBody').addEventListener('click', (event) => {
        const editButton = event.target.closest('.edit-product-btn');
        const expandButton = event.target.closest('.expand-btn');

        if (editButton) {
            const ref = editButton.getAttribute('data-ref');
            if (ref) {
                openEditProductModal(ref);
            }
        } else if (expandButton) {
            const ref = expandButton.getAttribute('data-ref');
            if (ref) {
                toggleCompositionView(ref, expandButton);
            }
        }
    });
    
    document.getElementById('mpsBody').addEventListener('click', (event) => {
        const editButton = event.target.closest('.edit-mp-btn');
        
        if (editButton) {
            const ref = editButton.getAttribute('data-ref');
            const supplier = editButton.getAttribute('data-supplier');
            const cost = parseFloat(editButton.getAttribute('data-cost'));
            if (ref && supplier && !isNaN(cost)) {
                openEditMpModal(ref, supplier, cost);
            }
        }
    });
}

async function connectToAppScript() {
    const loadingScreen = document.getElementById('loadingScreen');
    const mainContent = document.getElementById('mainContent');
    
    if (!appscriptUrl || appscriptUrl.includes('SUA_URL_AQUI')) {
        loadingScreen.innerHTML = `<div class="error-message">❌ Erro: URL do Apps Script não configurada. Por favor, edite o arquivo script.js com sua URL.</div>`;
        return;
    }

    try {
        const response = await fetch(`${appscriptUrl}?action=getData`);
        
        if (!response.ok) {
            throw new Error(`Erro HTTP: ${response.status}`);
        }

        const result = await response.json();
        
        if (!result.success) {
            throw new Error(result.error || 'Erro desconhecido');
        }

        products = result.data.products || [];
        allMps = result.data.allMps || {};
        suppliers = result.data.suppliers || [];
        deParaMap = result.data.deParaMap || {};
        unitConversionFactors = result.data.unitConversionFactors || {};

        filteredProducts = [...products];
        filterMps();

        loadingScreen.style.opacity = '0';
        setTimeout(() => {
            loadingScreen.style.display = 'none';
            mainContent.classList.remove('hidden');
        }, 500);

        updateProductsTable();
        populateFilters();

    } catch (error) {
        loadingScreen.innerHTML = `<div class="error-message">❌ Erro na conexão: ${error.message}</div>`;
    }
}

function handleFileUpload(file) {
    const reader = new FileReader();
    reader.onload = function(e) {
        const xmlContent = e.target.result;
        try {
            xmlData = parseXml(xmlContent);
            document.getElementById('fileName').textContent = file.name;
            document.getElementById('fileInfo').style.display = 'block';
            displayXmlResults();
        } catch (error) {
            alert(`Erro ao processar o arquivo XML: ${error.message}`);
            document.getElementById('fileInfo').style.display = 'none';
        }
    };
    reader.onerror = function() {
        alert('Erro ao ler o arquivo.');
    };
    reader.readAsText(file);
}

function parseXml(xmlString) {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlString, "text/xml");
    
    const errorNode = xmlDoc.querySelector('parsererror');
    if (errorNode) {
        throw new Error('Formato XML inválido.');
    }

    const items = xmlDoc.getElementsByTagName('det');
    const parsedData = [];
    
    for (let item of items) {
        const prodElement = item.getElementsByTagName('prod')[0];
        if (!prodElement) continue;

        const cProdElement = prodElement.getElementsByTagName('cProd')[0];
        if (!cProdElement) continue;

        const skuFornecedor = cProdElement.textContent;
        const ref = deParaMap[skuFornecedor];
        
        if (!ref) continue;
        
        const qTribElement = prodElement.getElementsByTagName('qTrib')[0];
        const uTribElement = prodElement.getElementsByTagName('uTrib')[0];
        
        const impostoElement = item.getElementsByTagName('imposto')[0];
        if (!impostoElement) continue;

        let vBC = 0;
        let vIPI = 0;

        const ipiElement = impostoElement.getElementsByTagName('IPI')[0];
        if (ipiElement) {
            const vBCIpiElement = ipiElement.getElementsByTagName('vBC')[0];
            if (vBCIpiElement) {
                vBC = parseFloat(vBCIpiElement.textContent) || 0;
            }
            const vIPIElement = ipiElement.getElementsByTagName('vIPI')[0];
            if (vIPIElement) {
                vIPI = parseFloat(vIPIElement.textContent) || 0;
            }
        }
        
        const qTrib = qTribElement ? parseFloat(qTribElement.textContent) : 1;
        let rawCost = 0;

        if (qTrib !== 0) {
            rawCost = (vBC + vIPI) / qTrib;
        } else {
            rawCost = 0;
        }
        
        let originalUnit = '';
        if (uTribElement) {
            originalUnit = uTribElement.textContent.toLowerCase().trim();
        }

        if (rawCost !== null) {
            parsedData.push({ ref, sku: skuFornecedor, rawCost: rawCost, originalUnit: originalUnit });
        }
    }
    return parsedData;
}

function displayXmlResults() {
    const resultsSection = document.getElementById('resultsSection');
    const resultsContent = document.getElementById('resultsContent');
    resultsContent.innerHTML = '';
    resultsSection.style.display = 'block';

    if (xmlData.length === 0) {
        resultsContent.innerHTML = '<p class="error">Nenhum produto válido encontrado no XML para comparação.</p>';
        return;
    }

    xmlData.forEach((xmlItem, index) => {
        const mpData = allMps[xmlItem.ref];
        const lowestCost = mpData && mpData.length > 0 ? Math.min(...mpData.map(cost => cost.custo)) : null;

        const itemDiv = document.createElement('div');
        itemDiv.classList.add('result-item');
        itemDiv.setAttribute('data-index', index);
        
        let umDaPlanilha = '';
        if (mpData && mpData.length > 0) {
            umDaPlanilha = mpData[0].um.toLowerCase().trim();
        }

        let selectOptions = `<option value="">Selecione a unidade</option>`;
        for (const unit in unitConversionFactors) {
            const selected = (unit === umDaPlanilha) ? 'selected' : '';
            selectOptions += `<option value="${unit}" ${selected}>${unit.toUpperCase()}</option>`;
        }

        itemDiv.innerHTML = `
            <div class="result-header">
                <span class="product-name">Matéria-Prima: ${xmlItem.ref} (SKU: ${xmlItem.sku})</span>
                <span class="status-badge" id="status-${index}">Aguardando...</span>
            </div>
            <div class="cost-comparison">
                <div class="cost-box">
                    <div class="cost-label">Custo no XML (Bruto)</div>
                    <div class="cost-value" id="xmlCostDisplay-${index}">R$ ${xmlItem.rawCost.toFixed(2)}</div>
                </div>
                <div class="cost-box">
                    <div class="cost-label">Menor Custo na Planilha</div>
                    <div class="cost-value">R$ ${lowestCost !== null ? lowestCost.toFixed(2) : 'N/A'}</div>
                </div>
            </div>
            <div class="unit-conversion">
                <label for="unit-${index}">Unidade do XML:</label>
                <select id="unit-${index}" onchange="recalculateAndCompare(${index})">
                    ${selectOptions}
                </select>
            </div>
            <p id="conversionInfo-${index}" class="unit-info hidden"></p>
        `;
        resultsContent.appendChild(itemDiv);
        
        if (umDaPlanilha) {
            recalculateAndCompare(index);
        }
    });
}

function recalculateAndCompare(index) {
    const xmlItem = xmlData[index];
    const selectElement = document.getElementById(`unit-${index}`);
    const selectedUnit = selectElement.value;
    const xmlCostDisplay = document.getElementById(`xmlCostDisplay-${index}`);
    const statusBadge = document.getElementById(`status-${index}`);
    const conversionInfo = document.getElementById(`conversionInfo-${index}`);

    if (!selectedUnit || !unitConversionFactors[selectedUnit]) {
        xmlCostDisplay.textContent = `R$ ${xmlItem.rawCost.toFixed(2)}`;
        statusBadge.textContent = 'Aguardando...';
        statusBadge.className = 'status-badge';
        conversionInfo.classList.add('hidden');
        return;
    }

    const conversionFactor = unitConversionFactors[selectedUnit];
    const convertedCost = xmlItem.rawCost / conversionFactor;

    xmlCostDisplay.textContent = `R$ ${convertedCost.toFixed(2)}`;
    xmlItem.convertedCost = convertedCost;

    const mpData = allMps[xmlItem.ref];
    const lowestCost = mpData && mpData.length > 0 ? Math.min(...mpData.map(cost => cost.custo)) : null;

    if (lowestCost !== null) {
        if (Math.abs(convertedCost - lowestCost) < 0.01) {
            statusBadge.textContent = 'Custo Ok';
            statusBadge.className = 'status-badge ok';
        } else {
            statusBadge.textContent = 'Custo Divergente';
            statusBadge.className = 'status-badge warning';
        }
    } else {
        statusBadge.textContent = 'MP não encontrada';
        statusBadge.className = 'status-badge not-found';
    }
    conversionInfo.classList.remove('hidden');
}

function calculateTotalRawMaterialCost(product) {
    let totalCost = 0;
    if (!product || !product.compositions) return 0;
    
    product.compositions.forEach(mp => {
        if (mp.costs.length > 0) {
            const lowestCost = Math.min(...mp.costs.map(cost => cost.custo));
            totalCost += (lowestCost * mp.quantity);
        }
    });
    return totalCost;
}

function calculateSuggestedSellingPrice(product) {
    const totalCost = calculateTotalRawMaterialCost(product);
    const markup = product.markup && !isNaN(product.markup) ? product.markup : 2.20;
    return totalCost * markup;
}

function updateProductsTable(page = currentPageProducts) {
    const tbody = document.getElementById('productsBody');
    tbody.innerHTML = '';
    
    const startIndex = (page - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const itemsToShow = filteredProducts.slice(startIndex, endIndex);

    if (itemsToShow.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="no-data">Nenhum produto encontrado.</td></tr>`;
    } else {
        itemsToShow.forEach((product) => {
            const suggestedPrice = calculateSuggestedSellingPrice(product);
            const row = document.createElement('tr');
            
            let priceCellContent = `R$ ${product.price.toFixed(2)}`;
            if (Math.abs(product.price - suggestedPrice) > 0.01) {
                priceCellContent += `<div class="sync-info">Sugestão: R$ ${suggestedPrice.toFixed(2)}</div>`;
            }

            row.innerHTML = `
                <td>${product.ref}</td>
                <td>${product.description}</td>
                <td>${priceCellContent}</td>
                <td>${product.markup ? product.markup.toFixed(2) : '-'}</td>
                <td>
                    <button class="edit-product-btn" data-ref="${product.ref}">
                        <span class="gg-pen"></span>
                    </button>
                    <button class="expand-btn" data-ref="${product.ref}">
                        ${product.compositions.length > 0 ? '<span class="gg-push-chevron-down"></span>' : '-'}
                    </button>
                </td>
            `;
            tbody.appendChild(row);
        });
    }
    
    renderPaginationControls('productsPagination', filteredProducts.length, page, updateProductsTable);
    currentPageProducts = page;
}

function filterProducts() {
    const filterValue = document.getElementById('productRefFilter').value.toLowerCase();
    filteredProducts = products.filter(p => p.ref.toLowerCase().includes(filterValue));
    updateProductsTable(1);
}

function openEditProductModal(ref) {
    const product = products.find(p => p.ref === ref);
    if (!product) return;

    document.getElementById('editProductRef').value = product.ref;
    document.getElementById('editProductDesc').value = product.description;
    document.getElementById('editProductMarkup').value = product.markup ? product.markup.toFixed(2) : '2.20';
    document.getElementById('editProductPrice').value = product.price.toFixed(2);
    document.getElementById('editProductModal').classList.remove('hidden');
    document.getElementById('editProductStatus').textContent = '';
}

async function saveProductDetails() {
    const ref = document.getElementById('editProductRef').value;
    const newMarkup = parseFloat(document.getElementById('editProductMarkup').value);
    const newPrice = parseFloat(document.getElementById('editProductPrice').value);
    const saveStatus = document.getElementById('editProductStatus');

    if (isNaN(newMarkup) || isNaN(newPrice) || newMarkup <= 0 || newPrice <= 0) {
        saveStatus.textContent = '❌ Por favor, insira valores válidos.';
        return;
    }

    saveStatus.textContent = 'Salvando...';

    try {
        const response = await fetch(appscriptUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'updateProduct',
                data: { ref, newMarkup, newPrice }
            })
        });

        const result = await response.json();

        if (result.success) {
            saveStatus.textContent = '✅ Produto atualizado com sucesso!';
            connectToAppScript();
            setTimeout(() => {
                document.getElementById('editProductModal').classList.add('hidden');
            }, 2000);
        } else {
            saveStatus.textContent = `❌ Erro ao salvar: ${result.error}`;
        }
    } catch (error) {
        saveStatus.textContent = `❌ Erro de conexão: ${error.message}`;
    }
}

function toggleCompositionView(ref, button) {
    const product = products.find(p => p.ref === ref);
    if (!product || product.compositions.length === 0) return;

    const currentRow = button.closest('tr');
    const existingCompositionRow = document.getElementById(`composition-${ref}`);
    const iconSpan = button.querySelector('.gg-push-chevron-down');

    if (existingCompositionRow) {
        existingCompositionRow.remove();
        if (iconSpan) {
            iconSpan.classList.remove('rotated');
        }
    } else {
        const newRow = document.createElement('tr');
        newRow.id = `composition-${ref}`;
        newRow.className = 'composition-row';
        newRow.innerHTML = `<td colspan="5">
            <div class="composition-container">
                <h4>Composição de Matérias-Primas:</h4>
                <table class="composition-table">
                    <thead>
                        <tr>
                            <th>Ref MP</th>
                            <th>Qtd</th>
                            <th>Fornecedor</th>
                            <th>Custo Unitário (R$)</th>
                            <th>Custo Total (R$)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${product.compositions.map(mp => 
                            mp.costs.map(cost => `
                                <tr>
                                    <td>${mp.ref}</td>
                                    <td>${mp.quantity} un</td>
                                    <td>${cost.fornecedor}</td>
                                    <td>R$ ${cost.custo.toFixed(2)}</td>
                                    <td>R$ ${(mp.quantity * cost.custo).toFixed(2)}</td>
                                </tr>
                            `).join('')
                        ).join('')}
                    </tbody>
                </table>
            </div>
        </td>`;
        currentRow.parentNode.insertBefore(newRow, currentRow.nextSibling);
        
        if (iconSpan) {
            iconSpan.classList.add('rotated');
        }
    }
}

function populateFilters() {
    const supplierFilter = document.getElementById('supplierFilter');
    suppliers.forEach(supplier => {
        const option = document.createElement('option');
        option.value = supplier;
        option.textContent = supplier;
        supplierFilter.appendChild(option);
    });
}

function filterMps() {
    const selectedMpRef = document.getElementById('mpRefFilter').value.toLowerCase();
    const selectedSupplier = document.getElementById('supplierFilter').value;

    let tempMps = [];
    for (const ref in allMps) {
        if (selectedMpRef && !ref.toLowerCase().includes(selectedMpRef)) continue;

        allMps[ref].forEach(cost => {
            if (selectedSupplier && cost.fornecedor !== selectedSupplier) return;
            tempMps.push({ ref, ...cost });
        });
    }
    filteredMps = tempMps;
    updateMpsTable(1);
}

function updateMpsTable(page = currentPageMps) {
    const tbody = document.getElementById('mpsBody');
    tbody.innerHTML = '';

    const startIndex = (page - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const itemsToShow = filteredMps.slice(startIndex, endIndex);

    if (itemsToShow.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="no-data">Nenhuma matéria-prima encontrada com os filtros selecionados.</td></tr>`;
    } else {
        itemsToShow.forEach(mp => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${mp.ref}</td>
                <td>${mp.fornecedor}</td>
                <td>R$ ${mp.custo.toFixed(2)}</td>
                <td>
                    <button class="edit-mp-btn" data-ref="${mp.ref}" data-supplier="${mp.fornecedor}" data-cost="${mp.custo}">
                        <span class="gg-pen"></span>
                    </button>
                </td>
            `;
            tbody.appendChild(row);
        });
    }
    
    renderPaginationControls('mpsPagination', filteredMps.length, page, updateMpsTable);
    currentPageMps = page;
}

function openEditMpModal(ref, supplier, cost) {
    document.getElementById('editMpRef').value = ref;
    document.getElementById('editMpSupplier').value = supplier;
    document.getElementById('editMpCost').value = cost.toFixed(2);
    document.getElementById('editMpModal').classList.remove('hidden');
    document.getElementById('editMpStatus').textContent = '';
}

async function saveMpCost() {
    const ref = document.getElementById('editMpRef').value;
    const supplier = document.getElementById('editMpSupplier').value;
    const newCost = parseFloat(document.getElementById('editMpCost').value);
    const saveStatus = document.getElementById('editMpStatus');

    if (isNaN(newCost) || newCost <= 0) {
        saveStatus.textContent = '❌ Por favor, insira um custo válido.';
        return;
    }

    saveStatus.textContent = 'Salvando...';

    try {
        const response = await fetch(appscriptUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'updateMpCost',
                data: { ref, supplier, newCost }
            })
        });

        const result = await response.json();

        if (result.success) {
            saveStatus.textContent = '✅ Custo atualizado com sucesso!';
            connectToAppScript();
            setTimeout(() => {
                document.getElementById('editMpModal').classList.add('hidden');
            }, 2000);
        } else {
            saveStatus.textContent = `❌ Erro ao salvar: ${result.error}`;
        }
    } catch (error) {
        saveStatus.textContent = `❌ Erro de conexão: ${error.message}`;
    }
}

function renderPaginationControls(containerId, totalItems, currentPage, updateFunction) {
    const paginationContainer = document.getElementById(containerId);
    paginationContainer.innerHTML = '';
    
    const totalPages = Math.ceil(totalItems / itemsPerPage);
    if (totalPages <= 1) return;

    const prevBtn = document.createElement('button');
    prevBtn.className = 'page-btn';
    prevBtn.textContent = '◀';
    prevBtn.disabled = currentPage === 1;
    prevBtn.onclick = () => updateFunction(currentPage - 1);
    paginationContainer.appendChild(prevBtn);

    const startPage = Math.max(1, currentPage - 2);
    const endPage = Math.min(totalPages, currentPage + 2);

    for (let i = startPage; i <= endPage; i++) {
        const pageBtn = document.createElement('button');
        pageBtn.className = `page-btn ${i === currentPage ? 'active' : ''}`;
        pageBtn.textContent = i;
        pageBtn.onclick = () => updateFunction(i);
        paginationContainer.appendChild(pageBtn);
    }
    
    const nextBtn = document.createElement('button');
    nextBtn.className = 'page-btn';
    nextBtn.textContent = '▶';
    nextBtn.disabled = currentPage === totalPages;
    nextBtn.onclick = () => updateFunction(currentPage + 1);
    paginationContainer.appendChild(nextBtn);
}